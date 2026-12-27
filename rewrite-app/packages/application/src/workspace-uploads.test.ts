import assert from "node:assert/strict";
import test from "node:test";
import { workspaceLookup, workspaceStamp } from "./workspace-lookup.fixture.js";
import { createWorkspaceUploads } from "./workspace-uploads.js";

const input = { tenantKey: "study", workspaceKey: "workspace", fileName: "set.zip", sourceDocument: "", mediaType: " " };
const unexpected = (): never => assert.fail("Unexpected archive expansion or file update");

function fixture() {
  const calls: string[] = [];
  const uploads = createWorkspaceUploads({
    repository: {
      ...workspaceLookup(input, calls),
      getSourcePackageById: unexpected,
      listSourcePackagesByWorkspace: unexpected,
      listWorkspaceActivityEventsByWorkspace: unexpected
    },
    now: () => workspaceStamp,
    dependencies: { originalUiVersion: "19.2" },
    xmlValidationContext: { profile: "original-19" },
    requireLoginPassword: false,
    workspaceFiles: { ensureAvailable: unexpected },
    readWorkspaceZipEntry: unexpected,
    projectWorkspaceFile: unexpected,
    uploadPhysicalWorkspaceFile: unexpected
  });
  return { calls, uploads };
}

test("workspace lookup precedes archive metadata validation", async () => {
  const { calls, uploads } = fixture();
  await assert.rejects(uploads.uploadWorkspaceFile({ ...input, workspaceKey: "missing" }),
    { statusCode: 404, errorCode: "workspace_not_found" });
  assert.deepEqual(calls, ["tenant", "workspace missing"]);
});

test("an archive without a media type fails before the first entry is read", async () => {
  const { calls, uploads } = fixture();
  await assert.rejects(uploads.uploadWorkspaceFile(input),
    { statusCode: 400, errorCode: "source_package_media_type_required" });
  assert.deepEqual(calls, ["tenant", "workspace workspace"]);
});
