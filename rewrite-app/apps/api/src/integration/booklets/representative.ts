import type { IntegrationHttp } from "../http.js";
import { prepareBookletWorkspace } from "./workspace.js";
import { checkBookletReleases } from "./releases.js";
import { checkActivationAndRoster } from "./activation.js";
import { checkInvalidXml } from "./invalid-xml.js";
import { checkValidXml } from "./valid-xml.js";
import { checkTimedImport } from "./timed-import.js";
import { checkSchemaFallback } from "./schema-fallback.js";
import { checkSupportedEncodings } from "./encodings.js";
import { checkEncodingFailures } from "./invalid-encodings.js";
import { checkSchemaFacets } from "./schema.js";
import { checkUnitVersions } from "./unit-versions.js";
import { checkAdaptiveVersions } from "./adaptive-versions.js";
import { checkVariableReferences } from "./variable-references.js";
import { checkRestrictions } from "./restrictions.js";
import { checkNestedArchives } from "./archives.js";
import { checkHistoricalRosterAndAssets } from "./roster.js";
import { checkRosterValidation } from "./roster-validation.js";

export async function checkRepresentativeBooklets(client: IntegrationHttp, baseUrl: string): Promise<void> {
  const workspace = await prepareBookletWorkspace(client, baseUrl);
  const releases = await checkBookletReleases(workspace);
  await checkActivationAndRoster(workspace, releases);
  await checkInvalidXml(workspace);
  await checkValidXml(workspace);
  await checkTimedImport(workspace);
  const documents = await checkSchemaFallback(workspace);
  const encodings = await checkSupportedEncodings(workspace, documents);
  await checkEncodingFailures(workspace, documents, encodings);
  const schema = await checkSchemaFacets(workspace, documents);
  await checkUnitVersions(workspace, schema);
  await checkAdaptiveVersions(workspace, schema);
  await checkVariableReferences(workspace, schema);
  await checkRestrictions(workspace);
  await checkNestedArchives(workspace, documents, schema);
  const rosters = await checkHistoricalRosterAndAssets(workspace);
  await checkRosterValidation(workspace, rosters);
}
