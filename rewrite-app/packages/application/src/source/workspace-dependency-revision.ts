import type { SourcePackage, WorkspaceActivityEvent } from "@testcenter-rewrite-app/domain";
import { createHash } from "node:crypto";
import { originalPhysicalSourceIds } from "../original-workspace-content-type.js";
import { workspaceDefinitionChoices } from "../workspace-definition-choice.js";
import { literalResourceUnits, selectCurrentWorkspaceFiles } from "../workspace-file-catalog.js";
import { appendWorkspaceSourceRows } from "../workspace-file-revision.js";

export const createWorkspaceDependencySelectionRevision = (
  rootSourcePackageId: string,
  candidateSourcePackageIds: string[]
): string =>
  `sha256:${createHash("sha256")
    .update(
      JSON.stringify({
        rootSourcePackageId,
        candidateSourcePackageIds: [...candidateSourcePackageIds].sort()
      })
    )
    .digest("hex")}`;

export const createWorkspaceSourcePackageReferenceRevision = (input: {
  sourcePackages: SourcePackage[];
  activityEvents: WorkspaceActivityEvent[];
}): string => {
  const literalUnits = literalResourceUnits(input.activityEvents);
  const native = originalPhysicalSourceIds(input.activityEvents);
  const current = selectCurrentWorkspaceFiles(input.sourcePackages, input.activityEvents);
  const definitions = workspaceDefinitionChoices(current,input.activityEvents);
  const currentIds = new Set(current.map(source => source.sourcePackageId));
  const sourcePackages = [...input.sourcePackages]
    .sort((left, right) =>
      left.sourcePackageId.localeCompare(right.sourcePackageId)
    )
    .map(sourcePackage => ({
      sourcePackageId: sourcePackage.sourcePackageId,
      fileName: sourcePackage.fileName,
      mediaType: sourcePackage.mediaType,
      sourceDocument: sourcePackage.sourceDocument,
      status: sourcePackage.status,
      ...(definitions.has(sourcePackage.sourcePackageId) ? {definitionRevision:definitions.get(sourcePackage.sourcePackageId)?.definitionRevision ?? null} : {}),
      ...(!currentIds.has(sourcePackage.sourcePackageId) ? {outsideCurrentCatalog:true} : {}),
      ...(native.has(sourcePackage.sourcePackageId) ? {nativeWorkspaceFile:true} : {}),
      ...(literalUnits.has(sourcePackage.sourcePackageId) ? {literalResourceNames:true} : {})
    }));
  const activityEvents = input.activityEvents
    .filter(
      activityEvent =>
        activityEvent.eventType === "source_package_assembled" ||
        activityEvent.eventType === "workspace_file_removed" ||
        activityEvent.eventType === "source_package_replaced"
    )
    .sort((left, right) =>
      left.activityEventId.localeCompare(right.activityEventId)
    )
    .map(activityEvent => ({
      activityEventId: activityEvent.activityEventId,
      eventType: activityEvent.eventType,
      subjectId: activityEvent.subjectId,
      occurredAt: activityEvent.occurredAt,
      assemblyMode:
        typeof activityEvent.details.assemblyMode === "string"
          ? activityEvent.details.assemblyMode
          : null,
      rootSourcePackageId:
        typeof activityEvent.details.rootSourcePackageId === "string"
          ? activityEvent.details.rootSourcePackageId
          : null,
      replacementSourcePackageId:
        typeof activityEvent.details.replacementSourcePackageId === "string"
          ? activityEvent.details.replacementSourcePackageId
          : null,
      sourcePackageIds: Array.isArray(activityEvent.details.sourcePackages)
        ? activityEvent.details.sourcePackages
            .flatMap(member =>
              member &&
              typeof member === "object" &&
              "sourcePackageId" in member &&
              typeof member.sourcePackageId === "string"
                ? [member.sourcePackageId]
                : []
            )
            .sort()
        : []
    }));

  const hash = createHash("sha256").update('{"sourcePackages":');
  appendWorkspaceSourceRows(hash, sourcePackages);
  hash.update(',"activityEvents":').update(JSON.stringify(activityEvents)).update('}');
  return 'sha256:' + hash.digest('hex');
};
