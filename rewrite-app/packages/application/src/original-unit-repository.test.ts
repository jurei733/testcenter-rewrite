import assert from "node:assert/strict";
import test from "node:test";
import type { ParticipantSession } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import type { OriginalAuthenticationPort } from "./original-authentication.js";
import { createOriginalUnitPort } from "./original-unit.js";
import type { OriginalUnitInput, OriginalUnitTransform } from "./original-unit-record.js";

const stamp = "2026-02-01T10:00:00.000Z";
const person: ParticipantSession = {
  tenantId: "tenant",
  workspaceId: "workspace",
  participantSessionId: "participant",
  contentReleaseId: "release",
  groupKey: "group",
  loginKey: "login",
  status: "launched",
  createdAt: stamp
};
const request = { token: "person", testNumber: "007", unitName: "OwnedUnit" };
const unexpected = async (): Promise<never> => assert.fail("Unexpected authentication operation");
const auth: OriginalAuthenticationPort = {
  login: unexpected,
  person: unexpected,
  read: async ({ token }) => ({
    kind: "person",
    token,
    groupToken: "group",
    participantSession: person,
    requestedCode: ""
  }),
  assetContext: unexpected,
  logout: unexpected
};

function fixture() {
  const calls: string[] = [];
  // A full repository or a detached method would make this fixture fail.
  const repository = {
    async findOriginalTestNumber({ testNumber }: { testNumber: string }) {
      assert.equal(this, repository);
      calls.push("scope " + testNumber);
      if (testNumber !== "7") return null;
      return {
        testNumber,
        tenantId: "tenant",
        workspaceId: "workspace",
        participantSessionId: "participant",
        contentReleaseId: "release",
        testRunId: "run"
      };
    },
    async getOrCreateOriginalWorkspaceNumber() {
      assert.equal(this, repository);
      calls.push("workspace");
      return "42";
    },
    async getOriginalUnit(input: OriginalUnitInput, number?: string) {
      assert.equal(this, repository);
      calls.push("read " + input.unitName + " " + number);
      return null;
    },
    async mutateOriginalUnit(input: OriginalUnitInput, transform: OriginalUnitTransform) {
      assert.equal(this, repository);
      calls.push("mutate " + input.unitName);
      assert.deepEqual(transform(null).logs, []);
      return null;
    }
  };
  const port = createOriginalUnitPort({
    repository,
    auth,
    now: () => stamp,
    id: () => "log",
    file: async (_person, name, include, mapping) => {
      calls.push("file " + name + " " + include + " " + mapping.unitName);
      if (name === "Missing") throw new FirstSliceError(404, "fixture", "Unavailable");
      return { definition: "content", definitionType: "text/plain", captureAttachment: true };
    }
  });
  return { port, calls };
}

test("unit reads use the file name for delivery and the alias for stored data", async () => {
  const { port, calls } = fixture();
  assert.deepEqual(await port.read({ ...request, alias: "Alias", nativeUnitProtocol: "1" }), {
    definition: "content",
    definitionType: "text/plain",
    nativeAttachmentPending: true,
    nativeClocks: { version: 1, stateClocks: {}, partClocks: {} },
    state: {},
    dataParts: [],
    unitResponseType: ""
  });
  assert.deepEqual(calls, ["scope 7", "file OwnedUnit true Alias", "read Alias 7"]);
});

test("only a missing unit file asks the repository for the workspace number", async () => {
  const { port, calls } = fixture();
  await assert.rejects(port.read({ ...request, unitName: "Missing" }), {
    statusCode: 404,
    errorCode: "original_unit_file_unavailable",
    message: "No Unit with id `Missing` found on workspace `42`!"
  });
  assert.deepEqual(calls, ["scope 7", "file Missing false Missing", "workspace"]);
});

test("an unowned test cannot read a unit file or mutate the record", async () => {
  const { port, calls } = fixture();
  const other = { ...request, testNumber: "8" };
  const error = { statusCode: 403, errorCode: "original_test_forbidden" };
  await assert.rejects(port.read(other), error);
  await assert.rejects(port.putLog({ ...other, body: [] }), error);
  assert.deepEqual(calls, ["scope 8", "scope 8"]);
});

test("an authorized empty log batch still runs the repository mutation", async () => {
  const { port, calls } = fixture();
  await port.putLog({ ...request, body: [] });
  assert.deepEqual(calls, ["scope 7", "mutate OwnedUnit"]);
});
