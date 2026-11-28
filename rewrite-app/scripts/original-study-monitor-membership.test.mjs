import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import test from 'node:test';
import {Pool} from 'pg';
import {createFirstSliceServices, selectOriginalStudyMonitorMembers} from '@testcenter-rewrite-app/application';
import {createInMemoryFirstSliceRepository} from '@testcenter-rewrite-app/memory-store';
import {createFileFirstSliceStorage} from '@testcenter-rewrite-app/file-store';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {createPostgresFirstSliceStorage} from '@testcenter-rewrite-app/postgres-store';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';

const validator = await prepareOriginalXmlSchemaValidator(
  resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas'),
  process.env.FIRST_SLICE_XML_SCHEMA_DOWNLOAD !== 'false'
);
const password = 'Synthetic-membership-fixture';
const book = 'MEMBERSHIP.BOOK';
const unit = 'MEMBERSHIP.UNIT';
const xml = (type, schema, body) => `<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema}">${body}</${type}>`;
const roster = (...groups) => xml('Testtakers', 'testcenter-testtaker-xml/18.0', '<Metadata/>' + groups.join(''));
const group = (key, ...logins) => `<Group id="${key}" label="${key}">${logins.join('')}</Group>`;
const login = (name, mode, body = '') => `<Login name="${name}" pw="${password}" mode="${mode}">${body}</Login>`;
const member = name => login(name, 'run-hot-return', `<Booklet>${book}</Booklet>`);
const operators = group('OPERATORS', login('membership-monitor', 'monitor-study'));
const removed = group('REMOVED', member('membership-removed'));
const previous = group('PREVIOUS', member('membership-moved'));
const next = group('NEXT', member('membership-moved'));
const stepTimeout = 25_000;
const kinds = process.env.FIRST_SLICE_STORE === 'postgres' ? ['postgres'] : ['memory', 'file', 'sqlite'];

test('physical membership parsing is reused only for the same stored file contents', () => {
  const scope = {tenantId: 'cache-tenant', workspaceId: 'cache-workspace'};
  const actor = {...scope, participantSessionId: 'cache-actor', originalLoginKey: 'membership-monitor', groupKey: 'OPERATORS', mode: 'monitor-study'};
  const data = {scope, tenantActive: true, workspaceActive: true, entries: [],
    people: [{...actor, originalNameSuffix: '', originalOperationalMode: actor.mode}],
    bindings: [{...scope, loginKey: actor.originalLoginKey, groupKey: actor.groupKey}],
    operationalLogins: [{loginKey: actor.originalLoginKey, loginMode: actor.mode}]};
  const source = {...scope, sourcePackageId: 'cache-source', fileName: 'Testtakers/cache.xml', mediaType: 'application/xml', status: 'accepted'};
  const activityEvents = [{...scope, eventType: 'source_package_created', subjectId: source.sourcePackageId,
    details: {intakeMode: 'workspace_file', fileName: source.fileName}}];
  const members = group => selectOriginalStudyMonitorMembers(data, actor,
    {sourcePackages: [{...source, sourceDocument: roster(operators, group)}], activityEvents});
  const groups = group => members(group).map(member => member.groupKey);
  assert.deepEqual(groups(previous), ['PREVIOUS']);
  const assignment = members(previous)[0].bookletAssignments[0];
  assert.equal(Reflect.set(assignment, 'bookletKey', 'OTHER'), false);
  assert.deepEqual(groups(previous), ['PREVIOUS']);
  assert.deepEqual(groups(next), ['NEXT']);
  assert.deepEqual(groups(previous), ['PREVIOUS']);
});

for (const kind of kinds) {
  test(`${kind}: study claims and session rows follow current Testtakers membership`, async t => {
    // Cases build on preceding writes. Give each case and fixture hook its own deadline.
    const runCase = async (name, run) => {
      let completed = false;
      await t.test(name, {timeout: stepTimeout}, async () => {
        await run();
        completed = true;
      });
      assert.ok(completed, `Cannot continue the shared membership fixture after: ${name}`);
    };

    const schema = 'study_membership_' + randomUUID().replaceAll('-', '');
    const postgresUrl = kind === 'postgres' ? new URL(process.env.FIRST_SLICE_POSTGRES_URL) : null;
    postgresUrl?.searchParams.set('options', '-c search_path=' + schema);
    let directory, pool, schemaCreated, store;
    const open = () => kind === 'memory' ? {repository: createInMemoryFirstSliceRepository(), shutdown: async () => {}}
      : kind === 'file' ? createFileFirstSliceStorage(join(directory, 'state.json'))
      : kind === 'sqlite' ? createSqliteFirstSliceStorage(join(directory, 'state.sqlite'))
      : createPostgresFirstSliceStorage(postgresUrl.toString());
    let replacement, membershipRead, failRegistrationFor, registrationBoundary, lockBoundary;
    const connect = () => {
      const repository = store.repository;
      return createFirstSliceServices({originalXmlSchemaValidator: validator, xmlSchemaProfile: 'original-19', repository: {
        ...repository,
        async readOriginalStudyMonitorMembers(actor) {
          const members = await repository.readOriginalStudyMonitorMembers(actor);
          const hold = membershipRead;
          membershipRead = undefined;
          if (hold) {
            hold.read.resolve(members);
            await hold.resume.promise;
          }
          return members;
        },
        materializeOriginalStudyMonitor(actor, registration) {
          const boundary = registrationBoundary;
          registrationBoundary = undefined;
          if (boundary) return boundary(() => repository.materializeOriginalStudyMonitor(actor, registration));
          if (!failRegistrationFor) return repository.materializeOriginalStudyMonitor(actor, registration);
          let untilSecondTest;
          return repository.materializeOriginalStudyMonitor(actor, {
            ...registration,
            prepare() {
              const plan = registration.prepare();
              const index = plan.findIndex(item => item.member.loginKey === failRegistrationFor);
              assert.notEqual(index, -1);
              untilSecondTest = 2 + plan.slice(0, index).flatMap(item => item.people.flatMap(person => person.tests)).length;
              return plan;
            },
            id() {
              if (--untilSecondTest === 0) throw Error('synthetic failure after the first dependent Test write');
              return registration.id();
            }
          });
        },
        changeOriginalMonitorTestLock(...args) {
          const boundary = lockBoundary;
          lockBoundary = undefined;
          const write = () => repository.changeOriginalMonitorTestLock(...args);
          return boundary ? boundary(write) : write();
        },
        async reserveSourcePackageReplacement(input) {
          const reserved = await repository.reserveSourcePackageReplacement(input);
          const hold = replacement;
          replacement = undefined;
          if (reserved && hold) {
            hold.accepted.resolve();
            await hold.resume.promise;
          }
          return reserved;
        }
      }});
    };
    let services, tenant, workspace, scope, token, workspaceNumber;
    let deletedFile, originalRows, removedTest, movedTest, participant, before, csvBefore;
    const overlayBook = 'MEMBERSHIP.OVERLAY';
    const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
      services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
    const remove = file => services.contentIntake.deleteSourcePackage({...scope, sourcePackageId: file.sourcePackage.sourcePackageId, confirmation: file.sourcePackage.fileName});
    const rows = async groupKey => JSON.parse(await services.originalMonitor.sessions({token, groupKey}));
    const read = () => services.originalSession.read({token});
    const changeLock = (groupKey, testId, locked) => services.originalMonitor.changeLocks({token, groupKey, locked, body: {testIds: [testId]}});
    async function assertMembership(groups) {
      const claims = (await read()).claims.testGroupMonitor ?? [];
      assert.deepEqual(claims.map(({id}) => id).sort(), groups);
      assert.deepEqual((await rows()).map(({groupName}) => groupName).sort(), groups);
    }
    const statistics = () => services.originalMonitor.studyResults({token, workspacePathSegment: workspaceNumber, groups: 'REMOVED'});
    const exportCsv = () => services.originalWorkspaceReport.read({...scope, type: 'response', dataIds: 'REMOVED',
      accept: 'text/csv', useNewVersion: false}).then(result => result.body);

    t.before(async () => {
      directory = await mkdtemp(join(tmpdir(), 'study-membership-'));
      if (postgresUrl) {
        pool = new Pool({connectionString: process.env.FIRST_SLICE_POSTGRES_URL});
        await pool.query(`CREATE SCHEMA "${schema}"`);
        schemaCreated = true;
      }
      store = await open();
      services = connect();
      tenant = await services.platform.createTenant({tenantKey: 'membership', displayName: 'Membership'});
      workspace = await services.platform.createWorkspace({tenantKey: tenant.tenantKey, workspaceKey: 'study', displayName: 'Study'});
      scope = {tenantKey: tenant.tenantKey, workspaceKey: workspace.workspaceKey};
      await upload('player.html', '<html><script type="application/ld+json">' + JSON.stringify({
        $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
        id: 'membership-player', version: '1.2.3', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
        name: [{lang: 'en', value: 'Membership player'}]
      }) + '</script><main>Membership</main></html>', 'text/html');
      await upload('unit.xml', xml('Unit', 'unit-xml/17.6', `<Metadata><Id>${unit}</Id><Label>Unit</Label></Metadata><Definition player="membership-player@1.2.3">Definition</Definition>`));
      await upload('book.xml', xml('Booklet', 'testcenter-booklet-xml/18.0', `<Metadata><Id>${book}</Id><Label>Book</Label></Metadata><Units><Unit id="${unit}" label="Unit"/></Units>`));
      await upload('overlay-book.xml', xml('Booklet', 'testcenter-booklet-xml/18.0', `<Metadata><Id>${overlayBook}</Id><Label>Overlay</Label></Metadata><Units><Unit id="${unit}" label="Unit"/></Units>`));
      await upload('operators.xml', roster(operators));
      await upload('members.xml', roster(previous, removed));
      deletedFile = await upload('delete.xml', roster(group('DELETED', member('membership-deleted'))));
      ({token} = await services.originalSession.login({name: 'membership-monitor', password}));
      await assertMembership(['DELETED', 'PREVIOUS', 'REMOVED']);
      originalRows = await rows();
      removedTest = String(originalRows.find(row => row.groupName === 'REMOVED').testId);
      movedTest = originalRows.find(row => row.groupName === 'PREVIOUS').testId;
      participant = await services.originalAuthentication.login({name: 'membership-removed', password});
      await services.originalTest.read({token: participant.token, testNumber: removedTest});
      await services.originalUnit.patchState({token: participant.token, testNumber: removedTest, unitName: unit,
        body: {originalUnitId: unit, newState: [{key: 'PRESENTATION_PROGRESS', content: 'some', timeStamp: 1233}]}});
      await services.originalUnit.putResponse({token: participant.token, testNumber: removedTest, unitName: unit,
        body: {timeStamp: 1234, dataParts: {saved: 'membership-saved-response'}, responseType: 'synthetic'}});
      workspaceNumber = (await read()).claims.studyMonitor[0].id;
      before = await statistics();
      csvBefore = await exportCsv();
      assert.equal(before.length, 1);
      assert.match(csvBefore, /membership-saved-response/);
    }, {timeout: stepTimeout});

    t.after(async () => {
      try {
        await store?.shutdown();
      } finally {
        try {
          if (schemaCreated) await pool.query(`DROP SCHEMA "${schema}" CASCADE`);
        } finally {
          try {
            await pool?.end();
          } finally {
            if (directory) await rm(directory, {recursive: true, force: true});
          }
        }
      }
    }, {timeout: stepTimeout});

    await runCase('accepted replacement switches both views before registration resumes', async () => {
      const hold = {accepted: Promise.withResolvers(), resume: Promise.withResolvers()};
      replacement = hold;
      const pending = upload('members.xml', roster(next));
      try {
        await Promise.race([hold.accepted.promise, pending.then(() => assert.fail('No accepted replacement boundary'))]);
        assert.deepEqual((await rows()).map(({groupName}) => groupName).sort(), ['DELETED', 'NEXT']);
        await assertMembership(['DELETED', 'NEXT']);
        assert.deepEqual(await rows('REMOVED'), []);
        assert.equal((await rows('NEXT'))[0].testId, movedTest);
        await assert.rejects(changeLock('PREVIOUS', movedTest, true), error => error.errorCode === 'original_monitor_group_forbidden');
        await changeLock('NEXT', movedTest, true);
        assert.equal((await rows('NEXT'))[0].testState.status, 'locked');
        await changeLock('NEXT', movedTest, false);
        assert.equal((await rows('NEXT'))[0].testState.status, 'pending');
      } finally {
        hold.resume.resolve();
        assert.ok((await pending).replacedSourcePackageId);
      }
    });
    await runCase('ordinary deletion removes a physical-only group and leaves historical results intact', async () => {
      const deletedTest = originalRows.find(row => row.groupName === 'DELETED').testId;
      await remove(deletedFile);
      assert.deepEqual(await rows('DELETED'), []);
      await assert.rejects(changeLock('DELETED', deletedTest, true), error => error.errorCode === 'original_monitor_group_forbidden');
      await assertMembership(['NEXT']);
      assert.deepEqual(await statistics(), before);
      assert.deepEqual(await services.originalGroupResults.list({...scope, groups: ['REMOVED']}), before);
      assert.equal(await exportCsv(), csvBefore);
      const mapping = await store.repository.findOriginalTestNumber({...participant.participantSession, testNumber: removedTest});
      assert.ok(JSON.stringify(await store.repository.getOriginalUnit({...mapping, unitName: unit})).includes('membership-saved-response'));
    });
    await runCase('explicit same-identity reimport survives physical re-add, removal and reopening the store', async () => {
      const result = await services.workspaceAdminRead.importParticipantRoster({...scope, rosterText: roster(operators, removed)});
      assert.equal(result.updatedCount, 1);
      assert.equal(String((await rows('REMOVED'))[0]?.testId), removedTest);
      const physicalReadd = group('PHYSICAL.READD', login('membership-removed', 'run-trial', `<Booklet>${book}</Booklet>`));
      const readded = await upload('another.xml', roster(physicalReadd));
      await assertMembership(['NEXT', 'PHYSICAL.READD']);
      assert.equal((await rows('PHYSICAL.READD'))[0]?.mode, 'run-trial');
      await remove(readded);
      if (kind !== 'memory') {
        await store.shutdown();
        store = await open();
        services = connect();
      }
      const [restored] = await rows('REMOVED');
      assert.equal(String(restored?.testId), removedTest);
      assert.equal(restored.mode, 'run-hot-return');
      await assertMembership(['NEXT', 'REMOVED']);
      await assert.rejects(changeLock('PHYSICAL.READD', restored.testId, true), error => error.errorCode === 'original_monitor_group_forbidden');
      await changeLock('REMOVED', restored.testId, true);
      assert.equal((await rows('REMOVED'))[0].testState.status, 'locked');
      await changeLock('REMOVED', restored.testId, false);
    });
    await runCase('an ambiguous historical row remains available after a matching file is deleted', async () => {
      const file = await upload('legacy.xml', roster(group('LEGACY', member('membership-legacy'))));
      const logged = await services.originalSession.login({name: 'membership-monitor', password});
      token = logged.token;
      const [row] = await rows('LEGACY');
      const repo = store.repository;
      const entry = (await repo.listParticipantRosterEntriesByWorkspace(tenant.tenantId, workspace.workspaceId))
        .find(entry => entry.loginKey === 'membership-legacy');
      const passwordHash = await repo.getParticipantRosterPasswordHash(tenant.tenantId, workspace.workspaceId, entry.loginKey);
      await repo.saveParticipantRosterEntry({...entry, originalStudyMonitorMembership: undefined}, passwordHash);
      await upload('operators.xml', roster(operators));
      await remove(file);
      assert.deepEqual(await rows('LEGACY'), [row]);
      await assertMembership(['LEGACY', 'NEXT', 'REMOVED']);
    });
    for (const [source, groupKey] of [['standalone', 'FIRST.STANDALONE'], ['legacy', 'FIRST.LEGACY']]) {
      await runCase(`first materialization after a physical overlay uses the ${source} group and assigned test`, async () => {
        const name = 'membership-first-' + source;
        const prior = group(groupKey, login(name, 'run-hot-return', `<Booklet codes="OriginalCode">${book}</Booklet>`))
          .replace('><Login', ' validFor="37"><Login');
        await services.workspaceAdminRead.importParticipantRoster({...scope, rosterText: roster(operators, prior)});
        if (source === 'legacy') {
          const repo = store.repository;
          const entry = (await repo.listParticipantRosterEntriesByWorkspace(tenant.tenantId, workspace.workspaceId))
            .find(entry => entry.loginKey === name);
          const passwordHash = await repo.getParticipantRosterPasswordHash(tenant.tenantId, workspace.workspaceId, name);
          await repo.saveParticipantRosterEntry({...entry, originalStudyMonitorMembership: undefined}, passwordHash);
        }
        const overlay = await upload('first-overlay.xml', roster(
          group('FIRST.OVERLAY', login(name, 'run-trial', `<Booklet codes="OverlayCode">${overlayBook}</Booklet>`))
            .replace('><Login', ' validFor="7"><Login')));
        assert.ok((await read()).claims.testGroupMonitor.some(claim => claim.id === 'FIRST.OVERLAY'));
        assert.deepEqual(await rows('FIRST.OVERLAY'), []);
        await remove(overlay);
        if (kind !== 'memory') {
          await store.shutdown();
          store = await open();
          services = connect();
        }
        assert.deepEqual(await rows(groupKey), []);
        assert.ok((await read()).claims.testGroupMonitor.some(claim => claim.id === groupKey));
        const logged = await services.originalSession.login({name: 'membership-monitor', password});
        token = logged.token;
        const [restored] = await rows(groupKey);
        assert.ok(logged.claims.testGroupMonitor.some(claim => claim.id === groupKey));
        assert.equal(restored?.bookletName, book);
        assert.equal(restored.personLabel, name + '/OriginalCode');
        assert.equal(restored.mode, 'run-hot-return');
        const person = (await store.repository.listParticipantSessionsByWorkspace(tenant.tenantId, workspace.workspaceId))
          .find(person => person.originalLoginKey === name);
        assert.equal(Date.parse(person.validUntil) - Date.parse(person.createdAt), 37 * 60_000);
        assert.deepEqual(await rows('FIRST.OVERLAY'), []);
        assert.equal((await rows(groupKey)).length, 1);
      });
    }
    await runCase('an existing review test follows its current physical group for selected locks only', async () => {
      const review = login('membership-moved', 'run-review', `<Booklet>${book}</Booklet>`);
      const importReview = key => upload('members.xml', roster(
        group('NEXT', member('review-anchor-next'), ...(key === 'NEXT' ? [review] : [])),
        group('REVIEW.MOVED', member('review-anchor-moved'), ...(key === 'REVIEW.MOVED' ? [review] : []))
      ));
      await importReview('NEXT');
      try {
        assert.deepEqual(await rows('NEXT'), []);
        await changeLock('NEXT', movedTest, true);
        await importReview('REVIEW.MOVED');
        await assert.rejects(changeLock('NEXT', movedTest, false), error => error.statusCode === 400);
        assert.deepEqual(await rows('REVIEW.MOVED'), []);
        await changeLock('REVIEW.MOVED', movedTest, false);
      } finally {
        await upload('members.xml', roster(next));
      }
      assert.equal((await rows('NEXT'))[0]?.testState.status, 'pending');
    });
    await runCase('an already overlaid older snapshot retains group evidence across another write and reopen', async () => {
      const known = 'membership-older-existing', pending = 'membership-older-pending';
      const makeGroup = (key, names, code, assigned, minutes) => group(key,
        ...names.map(name => login(name, 'run-hot-return', `<Booklet codes="${code}">${assigned}</Booklet>`)))
        .replace('><Login', ` validFor="${minutes}"><Login`);
      const names = [known, pending];
      const prior = makeGroup('FIRST.OLDER', [known], 'OriginalCode', book, 37);
      await services.workspaceAdminRead.importParticipantRoster({...scope, rosterText: roster(operators, prior)});
      token = (await services.originalSession.login({name: 'membership-monitor', password})).token;
      const [before] = await rows('FIRST.OLDER');
      assert.equal(before?.personLabel, known + '/OriginalCode');
      assert.equal(before.bookletName, book);
      const unmaterialized = makeGroup('FIRST.OLDER', [pending], 'OriginalCode', book, 37);
      await services.workspaceAdminRead.importParticipantRoster({...scope, rosterText: roster(operators, unmaterialized)});
      const makeOverlay = code => roster(
        makeGroup('FIRST.OLDER', [known], code, overlayBook, 7),
        makeGroup('FIRST.OLDER.OVERLAY', [pending], code, overlayBook, 7)
      );
      const overlay = await upload('older-overlay.xml', makeOverlay('OverlayCode'));

      // Seed the exact older persisted shape after a physical write overwrote
      // its main row. For one Login even matching group/mode is insufficient.
      const membership = {groupKey: 'FIRST.OLDER', groupLabel: 'FIRST.OLDER',
        executionMode: 'run-hot-return', validFrom: null, validTo: null};
      const entries = storeRepository => storeRepository.listParticipantRosterEntriesByWorkspace(tenant.tenantId, workspace.workspaceId);
      const repo = store.repository;
      for (const entry of (await entries(repo)).filter(entry => names.includes(entry.loginKey))) {
        assert.equal(entry.bookletKey, overlayBook);
        assert.equal(entry.validForMinutes, 7);
        const passwordHash = await repo.getParticipantRosterPasswordHash(tenant.tenantId, workspace.workspaceId, entry.loginKey);
        await repo.saveParticipantRosterEntry({...entry, originalStudyMonitorMembership: membership}, passwordHash);
      }
      const verifyProjection = async () => {
        const logged = await services.originalSession.login({name: 'membership-monitor', password});
        token = logged.token;
        assert.ok(logged.claims.testGroupMonitor.some(claim => claim.id === 'FIRST.OLDER'));
        assert.deepEqual(await rows('FIRST.OLDER'), [before]);
        assert.deepEqual(await rows('FIRST.OLDER.OVERLAY'), []);
        const people = (await store.repository.listParticipantSessionsByWorkspace(tenant.tenantId, workspace.workspaceId))
          .filter(person => names.includes(person.originalLoginKey));
        assert.deepEqual(people.map(person => [person.originalLoginKey, person.participantCode]), [[known, 'OriginalCode']]);
      };
      await remove(overlay);
      await verifyProjection();

      const replacement = await upload('older-overlay.xml', makeOverlay('ReplacementCode'));
      await remove(replacement);
      if (kind !== 'memory') {
        await store.shutdown();
        store = await open();
        services = connect();
      }
      const stored = (await entries(store.repository)).filter(entry => names.includes(entry.loginKey));
      assert.equal(stored.length, names.length);
      for (const entry of stored) {
        assert.deepEqual(entry.originalStudyMonitorMembership, membership);
        assert.equal(entry.bookletKey, overlayBook);
      }
      await verifyProjection();

      const restored = makeGroup('FIRST.OLDER', names, 'OriginalCode', book, 37);
      await services.workspaceAdminRead.importParticipantRoster({...scope, rosterText: roster(operators, restored)});
      token = (await services.originalSession.login({name: 'membership-monitor', password})).token;
      const afterReimport = await rows('FIRST.OLDER');
      assert.deepEqual(afterReimport.find(row => row.testId === before.testId), before);
      const created = afterReimport.find(row => row.personLabel === pending + '/OriginalCode');
      assert.equal(created?.bookletName, book);
      assert.equal(afterReimport.length, 2);
    });
    await runCase('foreign claims stay scoped and a current role change revokes the old study capability', async () => {
      const other = await services.platform.createTenant({tenantKey: 'foreign', displayName: 'Foreign'});
      const otherWorkspace = await services.platform.createWorkspace({tenantKey: other.tenantKey, workspaceKey: 'study', displayName: 'Foreign study'});
      const otherNumber = await store.repository.getOrCreateOriginalWorkspaceNumber({tenantId: other.tenantId, workspaceId: otherWorkspace.workspaceId});
      await services.workspaceAdminRead.importParticipantRoster({tenantKey: other.tenantKey, workspaceKey: otherWorkspace.workspaceKey,
        rosterText: roster(group('FOREIGN', member('membership-removed')))});
      const groups = ['FIRST.LEGACY', 'FIRST.OLDER', 'FIRST.STANDALONE', 'LEGACY', 'NEXT', 'REMOVED'];
      assert.deepEqual((await read()).claims.testGroupMonitor.map(({id}) => id).sort(), groups);
      assert.deepEqual([...new Set((await rows()).map(({groupName}) => groupName))].sort(), groups);
      await assert.rejects(services.originalMonitor.studyResults({token, workspacePathSegment: otherNumber, groups: 'REMOVED'}),
        error => error.statusCode === 404);
      await upload('operators.xml', roster(group('OPERATORS', login('membership-monitor', 'monitor-group'))));
      await assert.rejects(statistics(), error => error.statusCode === 403 || error.statusCode === 410);
      await assert.rejects(rows('REMOVED'), error => error.statusCode === 403 || error.statusCode === 410);
      const session = await read().catch(error => {
        assert.equal(error.statusCode, 410);
        return null;
      });
      assert.equal(session?.claims.studyMonitor, undefined);
      await upload('operators.xml', roster(operators));
    });
    const signInStudy = (name = 'membership-monitor') => services.originalSession.login({name, password});
    const ids = {tenantId: tenant.tenantId, workspaceId: workspace.workspaceId};
    const people = () => store.repository.listParticipantSessionsByWorkspace(ids.tenantId, ids.workspaceId);
    const runs = () => store.repository.listTestRunsByWorkspace(ids.tenantId, ids.workspaceId);
    const bindings = () => store.repository.listOriginalLoginBindingsByWorkspace(ids.tenantId, ids.workspaceId);
    const setBoundaryMonitor = (name, mode = 'monitor-study', groupKey = name + '.operators') =>
      upload(name + '.xml', roster(group(groupKey, login(name, mode))));
    const groupsOf = access => (access.claims.testGroupMonitor ?? []).map(claim => claim.id);
    for (const change of ['replace', 'delete']) {
      await runCase(`a study actor ${change} after commit affects the next access check`, async () => {
        const name = 'dependent-' + change, groupKey = 'COMPLETED.' + change;
        const memberFile = await upload(name + '.xml', roster(group(groupKey, member(name))));
        const actorName = 'study-after-' + change;
        const actorGroup = actorName + '.operators';
        let actorFile = await setBoundaryMonitor(actorName);
        registrationBoundary = async write => {
          const committed = await write();
          assert.ok(committed);
          if (change === 'replace') actorFile = await setBoundaryMonitor(actorName, 'monitor-group');
          else {
            await remove(actorFile);
            actorFile = undefined;
          }
          return committed;
        };
        try {
          const logged = await signInStudy(actorName);
          assert.ok(groupsOf(logged).includes(groupKey));
          assert.ok(!groupsOf(logged).includes(actorGroup));
          assert.deepEqual(logged.access.testGroupMonitor, groupsOf(logged));
          assert.equal(logged.claims.studyMonitor, undefined);
          const [dependent] = (await people()).filter(person => person.originalLoginKey === name);
          assert.ok(dependent);
          assert.equal((await bindings()).filter(binding => binding.loginKey === name).length, 1);
          assert.equal((await runs()).filter(run => run.participantSessionId === dependent.participantSessionId).length, 1);
          await assert.rejects(services.originalMonitor.sessions({token: logged.token, groupKey}), error =>
            error.statusCode === (change === 'replace' ? 403 : 410));
          if (change === 'replace') {
            const current = await services.originalSession.read({token: logged.token});
            assert.deepEqual(groupsOf(current), [actorGroup]);
            assert.equal(current.claims.studyMonitor, undefined);
          } else {
            await assert.rejects(services.originalSession.read({token: logged.token}), error => error.errorCode === 'original_login_gone');
          }
        } finally {
          await remove(memberFile);
          if (actorFile) await remove(actorFile);
        }
      });
    }
    for (const change of ['replace', 'delete', 'move']) {
      await runCase(`a study actor ${change} before the writer leaves no dependant writes`, async () => {
        const name = 'blocked-' + change;
        const memberFile = await upload(name + '.xml', roster(group('BLOCKED.' + change, member(name))));
        const actorName = 'study-before-' + change;
        let actorFile = await setBoundaryMonitor(actorName);
        const runCount = (await runs()).length;
        registrationBoundary = async write => {
          if (change === 'replace') actorFile = await setBoundaryMonitor(actorName, 'monitor-group');
          else if (change === 'move') actorFile = await setBoundaryMonitor(actorName, 'monitor-study', 'MOVED.OPERATORS');
          else {
            await remove(actorFile);
            actorFile = undefined;
          }
          return write();
        };
        try {
          await assert.rejects(signInStudy(actorName), error => error.errorCode === 'original_monitor_forbidden');
          assert.ok(!(await people()).some(person => person.originalLoginKey === name));
          assert.ok(!(await bindings()).some(binding => binding.loginKey === name));
          assert.equal((await runs()).length, runCount);
        } finally {
          await remove(memberFile);
          if (actorFile) await remove(actorFile);
        }
      });
    }
    await runCase('a Booklet replacement before the writer applies to the new Test only', async () => {
      const name = 'new-booklet-revision';
      const file = await upload('booklet-race.xml', roster(group('CURRENT.BOOKLET', member(name))));
      const established = (await runs()).find(run => run.bookletKey === book);
      const replaceBooklet = label => upload('book.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
        `<Metadata><Id>${book}</Id><Label>${label}</Label></Metadata><Units><Unit id="${unit}" label="Unit"/></Units>`));
      registrationBoundary = async write => {
        const replacement = await replaceBooklet('Current revision');
        assert.equal(replacement.sourcePackage.status, 'accepted');
        assert.ok(replacement.replacedSourcePackageId);
        return write();
      };
      token = (await signInStudy()).token;
      const [dependent] = (await people()).filter(person => person.originalLoginKey === name);
      const [created] = (await runs()).filter(run => run.participantSessionId === dependent.participantSessionId);
      assert.equal(created.originalResultState.bookletLabel, 'Current revision');
      assert.equal((await store.repository.getTestRunById(established.testRunId)).originalResultState.bookletLabel, 'Book');
      await remove(file);
      await replaceBooklet('Book');
    });
    await runCase('public activity omits physical-deletion provenance and keeps the persisted marker', async () => {
      const file = await upload('activity.xml', roster(group('ACTIVITY', member('activity-member'))));
      await remove(file);
      const subjectId = file.sourcePackage.sourcePackageId;
      const [{activityEvent}] = await services.workspaceAdminRead.listWorkspaceActivityEvents({...scope, eventType: 'source_package_deleted', subjectId});
      const events = await store.repository.listWorkspaceActivityEventsByWorkspace(ids.tenantId, ids.workspaceId);
      const stored = events.find(event => event.eventType === 'source_package_deleted' && event.subjectId === subjectId);
      const {studyMonitorLegacyMembershipRecorded, ...publicDetails} = stored.details;
      assert.equal(studyMonitorLegacyMembershipRecorded, true);
      assert.deepEqual(activityEvent, {...stored, details: publicDetails});
    });
    const setLegacyMarker = async (name, marker) => {
      const repo = store.repository;
      const entry = (await repo.listParticipantRosterEntriesByWorkspace(ids.tenantId, ids.workspaceId)).find(row => row.loginKey === name);
      const hash = await repo.getParticipantRosterPasswordHash(ids.tenantId, ids.workspaceId, name);
      await repo.saveParticipantRosterEntry({...entry, originalStudyMonitorMembership: marker}, hash);
    };
    await runCase('a deleted member from a completed read creates no dependent objects', async () => {
      const name = 'deleted-dependant', groupKey = 'STALE.READ';
      const file = await upload('stale-read.xml', roster(group(groupKey, member(name))));
      const hold = {read: Promise.withResolvers(), resume: Promise.withResolvers()};
      membershipRead = hold;
      const pending = signInStudy();
      let baseline;
      try {
        const selected = await Promise.race([hold.read.promise, pending.then(() => assert.fail('No membership read boundary'))]);
        assert.ok(selected.some(row => row.loginKey === name));
        await remove(file);
        baseline = (await runs()).length;
      } finally {
        hold.resume.resolve();
      }
      const logged = await pending;
      token = logged.token;
      assert.ok(!(logged.claims.testGroupMonitor ?? []).some(claim => claim.id === groupKey));
      assert.deepEqual(await rows(groupKey), []);
      assert.ok(!(await people()).some(person => person.originalLoginKey === name));
      assert.ok(!(await bindings()).some(binding => binding.loginKey === name));
      assert.equal((await runs()).length, baseline);
    });
    await runCase('a failed dependent write rolls back the other writes in that login', async () => {
      const name = 'rolled-back-dependant', groupKey = 'WRITE.ROLLBACK';
      const file = await upload('rollback.xml', roster(group(groupKey,
        login(name, 'run-hot-return', `<Booklet>${book}</Booklet><Booklet>${overlayBook}</Booklet>`))));
      const baseline = (await runs()).length;
      failRegistrationFor = name;
      try {
        await assert.rejects(signInStudy(), /synthetic failure after the first dependent Test write/);
      } finally {
        failRegistrationFor = undefined;
      }
      assert.ok(!(await people()).some(person => person.originalLoginKey === name));
      assert.ok(!(await bindings()).some(binding => binding.loginKey === name));
      assert.equal((await runs()).length, baseline);
      token = (await signInStudy()).token;
      assert.deepEqual((await rows(groupKey)).map(row => row.bookletName).sort(), [book, overlayBook].sort());
      await remove(file);
    });
    await runCase('a pre-column physical row supplies no new assignment after deletion', async () => {
      const name = 'legacy-physical-no-person', groupKey = 'LEGACY.PHYSICAL';
      const file = await upload('legacy-physical.xml', roster(group(groupKey,
        login(name, 'run-hot-return', `<Booklet codes="OverlayCode">${overlayBook}</Booklet>`))));
      await setLegacyMarker(name, undefined);
      await remove(file);
      const baseline = (await runs()).length;
      token = (await signInStudy()).token;
      assert.deepEqual(await rows(groupKey), []);
      assert.ok(!(await people()).some(person => person.originalLoginKey === name));
      assert.ok(!(await bindings()).some(binding => binding.loginKey === name));
      assert.equal((await runs()).length, baseline);
    });
    await runCase('first login after accepting an operator-to-participant replacement creates its claimed Test', async () => {
      const name = 'former-group-monitor', groupKey = 'NEW.PARTICIPANT', fileName = 'converted-operator.xml';
      await upload(fileName, roster(group('FORMER.OPERATOR', login(name, 'monitor-group'))));
      const previousActor = (await services.originalAuthentication.login({name, password})).participantSession;
      const hold = {accepted: Promise.withResolvers(), resume: Promise.withResolvers()};
      replacement = hold;
      const pending = upload(fileName, roster(group(groupKey, member(name))));
      let firstTest;
      try {
        await Promise.race([hold.accepted.promise, pending.then(() => assert.fail('No accepted replacement boundary'))]);
        assert.ok((await store.repository.listOriginalOperationalLoginsByWorkspace(ids.tenantId, ids.workspaceId))
          .some(entry => entry.loginKey === name && entry.loginMode === 'monitor-group'));
        const logged = await signInStudy();
        token = logged.token;
        assert.ok(logged.claims.testGroupMonitor.some(claim => claim.id === groupKey));
        const live = await rows(groupKey);
        assert.deepEqual(live.map(row => [row.personLabel, row.bookletName]), [[name, book]]);
        firstTest = live[0].testId;
        const [converted] = (await people()).filter(person => person.originalLoginKey === name);
        assert.equal(converted.participantSessionId, previousActor.participantSessionId);
        assert.equal(converted.groupKey, groupKey);
      } finally {
        hold.resume.resolve();
        await pending;
      }
      assert.deepEqual((await rows(groupKey)).map(row => row.testId), [firstTest]);
      token = (await signInStudy()).token;
      assert.deepEqual((await rows(groupKey)).map(row => row.testId), [firstTest]);
    });
    for (const [mode, physical] of [['run-review', false], ['run-demo', true], ['monitor-group', true]]) {
      await runCase(`an existing ${mode} Test stays lockable outside the live list`, async () => {
        const name = 'hidden-' + mode, anchor = 'active-' + mode, groupKey = 'ACTIVE.' + mode;
        const source = (mode, anchored) => group(groupKey, ...(anchored ? [member(anchor)] : []),
          login(name, mode, mode === 'monitor-group' ? '' : `<Booklet>${book}</Booklet>`));
        const write = async (mode, anchored = true) => physical ? upload('demo-lock.xml', roster(source(mode, anchored)))
          : services.workspaceAdminRead.importParticipantRoster({...scope, rosterText: roster(operators, source(mode, anchored))});
        await write('run-hot-return');
        token = (await signInStudy()).token;
        const testId = (await rows(groupKey)).find(row => row.personLabel === name).testId;
        await write(mode);
        if (!physical) await setLegacyMarker(name, null);
        assert.deepEqual((await rows(groupKey)).map(row => row.personLabel), [anchor]);
        const target = (await people()).find(person => person.originalLoginKey === name);
        const mapping = await store.repository.findOriginalTestNumber({...target, testNumber: String(testId)});
        const saved = () => store.repository.getTestRunById(mapping.testRunId);
        await assert.rejects(changeLock('NEW.PARTICIPANT', testId, true), error => error.statusCode === 400);
        for (const locked of [true, false]) {
          await changeLock(groupKey, testId, locked);
          assert.equal((await saved()).locked, locked);
        }
        if (physical) {
          lockBoundary = async change => {
            await write(mode, false);
            return change();
          };
          await assert.rejects(changeLock(groupKey, testId, true), error => error.errorCode === 'original_monitor_group_forbidden');
          assert.ok(!groupsOf(await read()).includes(groupKey));
          await assert.rejects(services.originalMonitor.changeLocks({token, groupKey, locked: true, body: {testIds: []}}),
            error => error.errorCode === 'original_monitor_group_forbidden');
          assert.equal((await saved()).locked, false);
        }
      });
    }
  });
}
