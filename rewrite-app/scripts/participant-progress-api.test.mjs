import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { Pool } from "pg";
import { productionApiRoutes as routes, resolveRoutePath } from "@testcenter-rewrite-app/contracts";
import { mergeCapturedVeronaUnitResponse, parseCapturedVeronaUnitResponse } from "@testcenter-rewrite-app/contracts/participant-response-capture";
import { createSqliteFirstSliceRepository } from "@testcenter-rewrite-app/sqlite-store";
import { createPostgresFirstSliceStorage } from "@testcenter-rewrite-app/postgres-store";
import { createProductionApiServer } from "../apps/api/dist/apps/api/src/index.js";
import { localDemoSourcePackage } from "../apps/api/dist/apps/api/src/local-demo-bootstrap.js";

const postgres = process.env.FIRST_SLICE_STORE === "postgres";
test(`real ${postgres ? "PostgreSQL" : "SQLite"} participant progress API preserves accepted deliveries and capture times`, async t => {
  const directory = await mkdtemp(join(tmpdir(), "testcenter-progress-api-"));
  const file = join(directory, "owned.sqlite");
  const schema = `owned_progress_api_${randomUUID().replaceAll("-", "")}`;
  const environment = { FIRST_SLICE_STORE: postgres ? "postgres" : "sqlite", FIRST_SLICE_SQLITE_FILE: file,
    FIRST_SLICE_BOOTSTRAP_DEMO: "false", FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
    FIRST_SLICE_XML_SCHEMA_PROFILE: "legacy-compatibility",
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: "", REQUIRE_LOGIN_PASSWORD: "false" };
  let rootPool, schemaCreated = false, freshStorage;
  if (postgres) {
    assert.ok(process.env.FIRST_SLICE_POSTGRES_URL, "The PostgreSQL API proof requires its own configured test database.");
    const url = new URL(process.env.FIRST_SLICE_POSTGRES_URL);
    url.searchParams.set("options", `-c search_path=${schema}`);
    environment.FIRST_SLICE_POSTGRES_URL = url.toString();
    rootPool = new Pool({ connectionString: process.env.FIRST_SLICE_POSTGRES_URL });
  }
  const cleanup = async () => {
    try { await freshStorage?.shutdown(); }
    finally {
      try { if (schemaCreated) await rootPool.query(`DROP SCHEMA "${schema}" CASCADE`); }
      finally { await rootPool?.end(); await rm(directory, { recursive: true, force: true }); }
    }
  };
  const readFreshRepository = async () => {
    if (!postgres) return createSqliteFirstSliceRepository(file);
    freshStorage ??= await createPostgresFirstSliceStorage(environment.FIRST_SLICE_POSTGRES_URL);
    return freshStorage.repository;
  };
  const previous = new Map(Object.keys(environment).map(key => [key, process.env[key]]));
  let server;
  try {
    if (postgres) { await rootPool.query(`CREATE SCHEMA "${schema}"`); schemaCreated = true; }
    Object.assign(process.env, environment);
    server = await createProductionApiServer();
  } catch (error) {
    await cleanup();
    throw error;
  } finally {
    for (const [key, value] of previous) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
  try {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const request = async (method, path, body, token, expected = 200) => {
      const response = await fetch(base + path, { method,
        headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
      const payload = response.status === 204 || response.status === 205 ? null : await response.json();
      assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(payload)}`);
      return payload;
    };
    const password = "Owned-command-API-2026!";
    await request("POST", routes.admin.bootstrap, { username: "owned-command", password }, undefined, 201);
    const operator = (await request("POST", routes.admin.signIn, { username: "owned-command", password })).sessionToken;
    const tenantKey = "owned-progress-tenant", workspaceKey = "owned";
    await request("POST", routes.platform.createTenant, { tenantKey, displayName: "Owned command test" }, operator, 201);
    const workspace = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
    await request("POST", resolveRoutePath(routes.workspace.createWorkspace, { tenantKey }), { workspaceKey, displayName: "Owned command test" }, operator, 201);
    const content = JSON.parse(localDemoSourcePackage.sourceDocument);
    const firstBooklet = content.bookletEntries[0].bookletKey;
    const second = { ...structuredClone(content.bookletEntries[0]), bookletKey: "owned-second" };
    second.unitEntries = second.unitEntries.map(unit => ({ ...unit, unitKey: `second-${unit.unitKey}` }));
    const option = (optionKey, threshold) => ({
      optionKey, displayLabel: optionKey, conditions: threshold === undefined ? [] : [{
        source: { type: "Value", unitKey: "decision", variableKey: "var3", defaultValue: "" },
        expression: { type: "greaterThan", value: threshold }
      }]
    });
    const routeOptions = { "route-twenty": "20", "route-ten": "10", "route-fallback": "fallback" };
    const adaptive = {
      bookletKey: "owned-adaptive", displayLabel: "Adaptive option order",
      stateEntries: [{
        stateKey: "level", displayLabel: "Level", options: [option("20", "2"), option("10", "4"), option("fallback")]
      }],
      testletEntries: Object.entries(routeOptions).map(([testletKey, optionKey]) => ({
        testletKey, displayLabel: testletKey, parentTestletKey: null,
        restrictions: { show: { stateKey: "level", optionKey } }
      })),
      unitEntries: ["decision", ...Object.keys(routeOptions), "end"].map(unitKey => ({
        ...content.bookletEntries[0].unitEntries[0], unitKey, displayLabel: unitKey,
        testletPath: Object.hasOwn(routeOptions, unitKey) ? [unitKey] : []
      }))
    };
    content.bookletEntries.push(second, adaptive);
    const uploaded = await request("POST", workspace + "/source-packages", { fileName: "commands.json", mediaType: "application/json", contentStructure: content }, operator, 201);
    const imported = await request("POST", workspace + "/import-jobs", { sourcePackageId: uploaded.sourcePackage.sourcePackageId }, operator, 201);
    await request("POST", workspace + `/content-releases/${imported.stagedContentRelease.contentReleaseId}/activate`, { activatedByActorId: "owned" }, operator);
    await request("POST", workspace + "/participant-roster", { rosterText: JSON.stringify(["selected", "other"].map(loginKey => ({
      loginKey, groupKey: "owned", displayName: loginKey, executionMode: "run-hot-return",
      booklets: [{ id: firstBooklet }, { id: second.bookletKey }, { id: adaptive.bookletKey }]
    }))) }, operator, 201);
    const login = async loginKey => request("POST", routes.participant.signIn, { tenantKey, workspaceKey, loginKey });
    const selected = await login("selected"), other = await login("other");
    const sessionId = selected.participantSession.participantSessionId;
    const launch = async (identity, bookletKey) => (await request("POST", routes.participant.launch,
      { participantSessionId: identity.participantSession.participantSessionId, bookletKey }, identity.sessionToken)).testRun;
    const run = await launch(selected, firstBooklet), otherBookletRun = await launch(selected, second.bookletKey);
    const foreign = await launch(other, firstBooklet);
    const savePath = testRunId => resolveRoutePath(routes.participant.saveProgress, { testRunId });
    const save = (body, token = selected.sessionToken, expected = 200, target = run.testRunId) => request('POST', savePath(target), body, token, expected);
    const repository = await readFreshRepository();
    await t.test("F21: old adaptive routes survive reopening and progress until a new answer", async () => {
      const run = await launch(selected, adaptive.bookletKey);
      const ownedSave = (body, expected = 200, token = selected.sessionToken) =>
        save({ status: "running", ...body }, token, expected, run.testRunId);
      const answer = (value, captureTimestamp) => mergeCapturedVeronaUnitResponse("", {
        captureTimestamp, unitState: { unitStateDataType: "iqb-standard@1.0",
          dataParts: { answers: JSON.stringify([{ id: "var3", status: "VALUE_CHANGED", value }]) } }
      });
      const oldResponse = answer("5", 200);
      const seed = (overrides = {}) => repository.saveTestRun({
        ...run, currentUnitKey: "decision", unitResponses: { decision: oldResponse },
        bookletStates: { level: "20" }, ...overrides
      });
      const project = async () => {
        const { currentRunState: state } = await request("GET",
          `/api/v1/participant/sessions/${sessionId}/current-state?testRunId=${run.testRunId}`, undefined, selected.sessionToken);
        return { current: state.currentUnit.unitKey, level: state.testRun.bookletStates.level,
          automatic: state.adaptiveStates[0].automaticOptionKey,
          visible: state.bookletUnits.map(unit => unit.unitKey) };
      };
      const view = (current, level) => ({
        current, level, automatic: "10", visible: ["decision", level === "10" ? "route-ten" : "route-twenty", "end"]
      });
      assert.equal(run.bookletStates.level, "fallback");
      const { testRun: fresh } = await ownedSave({ responseUnitKey: "decision", unitResponse: oldResponse });
      const freshOverlap = await project();

      await seed();
      const { testRun: resumed } = await request("POST",
        resolveRoutePath(routes.participant.resumeSession, { participantSessionId: sessionId }),
        { bookletKey: adaptive.bookletKey }, selected.sessionToken);
      const reopened = await project();
      const hidden = await ownedSave({ currentUnitKey: "route-ten" }, 409);
      assert.ok(hidden.details.deniedReasons.includes("adaptive_unit_hidden"));
      const before = await repository.getTestRunById(run.testRunId);
      await ownedSave({ currentUnitKey: "route-twenty" }, 401, other.sessionToken);
      assert.deepEqual(await repository.getTestRunById(run.testRunId), before);
      const { testRun: advanced } = await ownedSave({ currentUnitKey: "route-twenty" });
      const afterAdvance = await project();

      await ownedSave({ currentUnitKey: "decision" });
      const beforeRejected = await repository.getTestRunById(run.testRunId);
      const newResponse = answer("6", 400);
      const delivery = { deliveryId: randomUUID(), responseUnitKey: "decision", unitResponse: newResponse };
      const rejected = await ownedSave({ ...delivery, currentUnitKey: "route-twenty" }, 409);
      assert.ok(rejected.details.deniedReasons.includes("adaptive_unit_hidden"));
      const afterRejected = await repository.getTestRunById(run.testRunId);
      assert.deepEqual(afterRejected, beforeRejected);
      const { testRun: accepted } = await ownedSave({ ...delivery, currentUnitKey: "route-ten" });
      const afterNewAnswer = await project();

      await seed({ currentUnitKey: "route-twenty" });
      const { testRun: stayed } = await ownedSave({});
      const afterStay = await project();

      await seed();
      const { testRun: stale } = await ownedSave({
        responseOnly: true, responseUnitKey: "decision", unitResponse: answer("3", 100)
      });
      await seed();
      const playerUpdate = mergeCapturedVeronaUnitResponse(oldResponse, {
        captureTimestamp: 300, unitState: { presentationProgress: "complete" }
      });
      const { testRun: playerOnly } = await ownedSave({
        responseOnly: true, responseUnitKey: "decision", unitResponse: playerUpdate
      });

      await seed({ bookletStates: {} });
      const recovered = await project();
      assert.deepEqual((await repository.getTestRunById(run.testRunId)).bookletStates, { level: "10" });
      await seed({ bookletStates: { level: "retired" } });
      const { testRun: repaired } = await ownedSave({ currentUnitKey: "route-ten" });
      await seed({ presetBookletStates: { level: "20" } });
      const { testRun: preset } = await ownedSave({ responseUnitKey: "decision", unitResponse: newResponse });

      assert.deepEqual(freshOverlap, view("decision", "10"));
      assert.deepEqual(fresh.bookletStates, { level: "10" });
      assert.equal(resumed.testRunId, run.testRunId);
      assert.deepEqual(resumed.bookletStates, { level: "20" });
      assert.deepEqual(reopened, view("decision", "20"));
      assert.deepEqual(afterAdvance, view("route-twenty", "20"));
      assert.deepEqual(afterStay, view("route-twenty", "20"));
      assert.deepEqual(advanced.bookletStates, { level: "20" });
      assert.deepEqual(stayed.bookletStates, { level: "20" });
      for (const saved of [advanced, stayed, stale, afterRejected]) {
        assert.equal(saved.unitResponses.decision, oldResponse);
        assert.deepEqual(saved.bookletStates, { level: "20" });
      }
      assert.equal(playerOnly.unitResponses.decision, playerUpdate);
      assert.deepEqual(playerOnly.bookletStates, { level: "20" });
      assert.equal(accepted.unitResponses.decision, newResponse);
      assert.deepEqual(afterNewAnswer, view("route-ten", "10"));
      assert.deepEqual(recovered, view("decision", "10"));
      assert.deepEqual(repaired.bookletStates, { level: "10" });
      assert.equal(preset.unitResponses.decision, newResponse);
      assert.deepEqual(preset.bookletStates, { level: "20" });
    });
    const old = { deliveryId: randomUUID(), responseUnitKey: run.currentUnitKey, status: 'running', unitResponse: 'Older HTTP answer Ä/β', responseTimestamp: 10 };
    await t.test('the route forwards capture time and ignores a distinct older opaque response', async () => {
      await save(old);
      await save({ ...old, deliveryId: randomUUID(), unitResponse: 'Current HTTP answer Ω', responseTimestamp: 20 });
      const accepted = await save({ ...old, deliveryId: randomUUID(), responseTimestamp: 11 });
      assert.equal(accepted.testRun.unitResponses[run.currentUnitKey], 'Current HTTP answer Ω');
      assert.deepEqual(accepted.testRun.unitResponseFieldTimestamps[run.currentUnitKey], { opaque: 20 });
    });
    await t.test('duplicate retries return current data and altered accepted IDs conflict', async () => {
      const before = await repository.getTestRunById(run.testRunId);
      const duplicate = await save(old);
      assert.equal(duplicate.testRun.unitResponses[run.currentUnitKey], before.unitResponses[run.currentUnitKey]);
      const conflict = await save({ ...old, unitResponse: 'Changed accepted payload' }, selected.sessionToken, 409);
      assert.equal(conflict.error, 'participant_delivery_conflict');
      assert.deepEqual(await repository.getTestRunById(run.testRunId), before);
    });
    await t.test('credentials and selected-Run ownership protect accepted retry receipts', async () => {
      for (const token of [undefined, 'invalid-token', other.sessionToken, operator]) {
        await request('POST', savePath(run.testRunId), old, token, 401);
      }
      await save(old, selected.sessionToken, 401, foreign.testRunId);
      const independent = await save({ ...old, responseUnitKey: otherBookletRun.currentUnitKey }, selected.sessionToken, 200, otherBookletRun.testRunId);
      assert.equal(independent.testRun.unitResponses[otherBookletRun.currentUnitKey], old.unitResponse);
    });
    await t.test('invalid clocks fail through the HTTP boundary without changing data', async () => {
      const before = await repository.getTestRunById(run.testRunId);
      for (const responseTimestamp of [null, 0, -1, 1.5, '20']) {
        const rejected = await save({ ...old, deliveryId: randomUUID(), responseTimestamp }, selected.sessionToken, 400);
        assert.equal(rejected.error, 'participant_response_timestamps_invalid');
      }
      const invalid = JSON.stringify({ kind: 'verona_unit_state', version: 1, unitState: { dataParts: { a: 'Forged' } }, fieldTimestamps: { dataParts: { a: -1 } } });
      await save({ ...old, deliveryId: randomUUID(), unitResponse: invalid }, selected.sessionToken, 400);
      assert.deepEqual(await repository.getTestRunById(run.testRunId), before);
    });
    await t.test('response-only first receipts retain the current controls and upgraded legacy retries keep their identity', async () => {
      const secondUnitKey = content.bookletEntries[0].unitEntries[1].unitKey;
      const newest = { ...old, deliveryId: randomUUID(), currentUnitKey: secondUnitKey, status: 'paused',
        unitResponse: 'Newest answer with current paused controls', responseTimestamp: 30 };
      await save(newest);
      const before = await repository.getTestRunById(run.testRunId);
      const delayed = { ...old, deliveryId: randomUUID(), responseOnly: true, responseTimestamp: 25 };
      const accepted = await save(delayed);
      assert.equal(accepted.testRun.status, 'paused'); assert.equal(accepted.testRun.pauseSource, before.pauseSource);
      assert.equal(accepted.testRun.currentUnitKey, secondUnitKey);
      assert.equal(accepted.testRun.unitResponses[run.currentUnitKey], newest.unitResponse);
      const upgraded = await save({ ...old, responseOnly: true });
      assert.deepEqual(upgraded.testRun, accepted.testRun);
      const conflict = await save({ ...delayed, responseOnly: false }, selected.sessionToken, 409);
      assert.equal(conflict.error, 'participant_delivery_conflict');
      for (const patch of [{ responseOnly: 'true' }, { responseOnly: null }, { currentUnitKey: secondUnitKey },
        { responseUnitKey: undefined }, { confirmTestletTimeLeave: true }]) {
        const rejected = await save({ ...delayed, deliveryId: randomUUID(), ...patch }, selected.sessionToken, 400);
        assert.equal(rejected.error, 'participant_response_delivery_invalid');
      }
      assert.deepEqual(JSON.parse(JSON.stringify(await repository.getTestRunById(run.testRunId))), accepted.testRun);
    });
    await t.test('the selected-Run HTTP state carries legacy clocks needed for fresh input from a slower device clock', async () => {
      const unitKey = otherBookletRun.currentUnitKey, target = otherBookletRun.testRunId;
      await save({ deliveryId: randomUUID(), responseUnitKey: unitKey, unitResponse: '', status: 'running' }, selected.sessionToken, 200, target);
      const scoped = await request('GET', `/api/v1/participant/sessions/${sessionId}/current-state?testRunId=${target}`, undefined, selected.sessionToken);
      const clocks = scoped.currentRunState.testRun.unitResponseFieldTimestamps[unitKey];
      const clientClock = Date.now() - 60_000;
      const response = mergeCapturedVeronaUnitResponse('', { unitState: { dataParts: { answer: 'Fresh HTTP input Ä/β\n  \u0000 ' } },
        captureTimestamp: clientClock, storedFieldTimestamps: clocks });
      const accepted = await save({ deliveryId: randomUUID(), responseOnly: true, responseUnitKey: unitKey, unitResponse: response,
        responseTimestamp: clientClock, status: 'running' }, selected.sessionToken, 200, target);
      assert.equal(accepted.testRun.unitResponses[unitKey], response);
      assert.equal(accepted.testRun.unitResponseFieldTimestamps[unitKey].dataParts.answer, clocks.opaque + 1);
      assert.equal((await repository.getTestRunById(target)).unitResponses[unitKey], response);
    });
    await t.test('a terminal lock accepts owned response-only HTTP writes while legacy writes and navigation remain blocked', async () => {
      const unitKey=old.responseUnitKey,secondUnitKey=content.bookletEntries[0].unitEntries[1].unitKey;
      await request('POST', workspace + `/monitor/open-runs/${run.testRunId}/commands`, { commandType: 'lock_test' }, operator);
      const before = await repository.getTestRunById(run.testRunId);
      assert.equal(before.locked, true);
      const acknowledged = await save(old); assert.equal(acknowledged.testRun.locked, true);
      await save({ ...old, deliveryId: randomUUID() }, selected.sessionToken, 423);
      assert.deepEqual(await repository.getTestRunById(run.testRunId), before);
      await request('POST', `/api/v1/participant/sessions/${sessionId}/native-commands`, { testRunId:run.testRunId,
        contentReleaseId:before.contentReleaseId,bookletKey:before.bookletKey,deliveryId:randomUUID(),keyword:'terminate',arguments:[],
        controllerStatus:before.status.toUpperCase(),timeStamp:Date.now(),commandCompletion:'browser-v1' },selected.sessionToken);
      const closed=await repository.getTestRunById(run.testRunId),parent=await repository.getParticipantSessionById(sessionId);
      assert.equal(closed.controllerEntry.active,false);assert.equal(closed.locked,true);
      const exact='Late locked HTTP answer Ω\n',response=mergeCapturedVeronaUnitResponse(closed.unitResponses[unitKey]??'',{
        unitState:{dataParts:{answer:exact}},captureTimestamp:Date.now(),storedFieldTimestamps:closed.unitResponseFieldTimestamps[unitKey] });
      const accepted=await save({deliveryId:randomUUID(),responseOnly:true,responseUnitKey:unitKey,unitResponse:response,responseTimestamp:Date.now(),status:'running'});
      assert.equal(parseCapturedVeronaUnitResponse(accepted.testRun.unitResponses[unitKey]).unitState.dataParts.answer,exact);
      for(const key of ['status','pauseSource','currentUnitKey','locked','controllerEntry','controllerDispatches','testletTimers','lockedTestletKeys','lockedUnitKeys'])assert.deepEqual(accepted.testRun[key],closed[key],key);
      assert.deepEqual(await repository.getParticipantSessionById(sessionId),parent);
      await save({deliveryId:randomUUID(),responseOnly:true,responseUnitKey:unitKey,unitResponse:response,currentUnitKey:secondUnitKey,status:'running'},selected.sessionToken,400);
    });
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await cleanup();
  }
});
