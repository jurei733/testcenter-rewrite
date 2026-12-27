import assert from "node:assert/strict";
import { readBookletCorpus } from "./expectations.js";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import type { IntegrationHttp } from "../http.js";

type BookletClient = Pick<
  IntegrationHttp,
  "requestJson" | "uploadOriginalAdaptiveUnitDependencies" | "uploadMinimalOriginalUnitDependencies"
>;

export async function prepareBookletWorkspace(client: BookletClient, baseUrl: string) {
  const { requestJson, uploadOriginalAdaptiveUnitDependencies, uploadMinimalOriginalUnitDependencies } = client;
  const corpus = readBookletCorpus(originalTestcenterCorpusRoot);
  assert.equal(
    corpus.sourceCommit,
    "284a4ffcd9452d56dddd51939707ac7f646c3da7"
  );

  const tenantKey = "integration-tenant-original-corpus";
  const workspaceKey = "integration-workspace-original-corpus";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });
  await uploadOriginalAdaptiveUnitDependencies(tenantKey, workspaceKey);
  await uploadMinimalOriginalUnitDependencies(tenantKey, workspaceKey, [
    "UNIT.SAMPLE",
    "testcenter-sample1",
    "testcenter-sample2",
    "testcenter-sample3",
    "CY-Unit.Sample-100",
    "CY-Unit.Sample-101",
    "CY-Unit.Sample-102",
    "CY-Unit.Sample-103",
    "CY-Unit.Sample-104"
  ]);

  let validationWorkspaceIndex = 0;
  const createValidationWorkspace = async (
    sourceLabel: string
  ): Promise<string> => {
    validationWorkspaceIndex += 1;
    const validationWorkspaceKey =
      `${workspaceKey}-validation-${validationWorkspaceIndex}`;
    const validationWorkspace = await requestJson(
      `/api/v1/tenants/${tenantKey}/workspaces`,
      {
        method: "POST",
        body: {
          workspaceKey: validationWorkspaceKey,
          displayName: validationWorkspaceKey
        }
      }
    );
    assert.equal(validationWorkspace.status, 201, sourceLabel);
    return validationWorkspaceKey;
  };

  return {
    corpus,
    tenantKey,
    workspaceKey,
    createValidationWorkspace,
    baseUrl,
    requestJson,
    uploadOriginalAdaptiveUnitDependencies,
    uploadMinimalOriginalUnitDependencies
  };
}

export type BookletWorkspace = Awaited<ReturnType<typeof prepareBookletWorkspace>>;
