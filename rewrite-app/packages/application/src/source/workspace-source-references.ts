import type { SourcePackage, WorkspaceActivityEvent } from "@testcenter-rewrite-app/domain";
import { originalPhysicalSourceIds } from "../original-workspace-content-type.js";
import type { XmlSchemaProfile } from "../original-xml-schema.js";
import { resolveWorkspaceDependencySourcePackages } from "./workspace-dependencies.js";
import type { WorkspaceDependencySourceResolution } from "./workspace-dependencies.js";
import { createWorkspaceDependencyAnalysis } from "./workspace-dependency-candidates.js";
import { literalResourceUnits, selectCurrentWorkspaceFiles } from "../workspace-file-catalog.js";

export const collectWorkspaceSourcePackageReferences = (input: {
  sourcePackages: SourcePackage[];
  activityEvents: WorkspaceActivityEvent[];
  xmlSchemaProfile: XmlSchemaProfile;
}): Array<{
  sourcePackageId: string;
  referencingSourcePackageId: string;
  historicalAssemblyId?: string;
}> => {
  const sourcePackageById = new Map(
    input.sourcePackages.map(sourcePackage => [
      sourcePackage.sourcePackageId,
      sourcePackage
    ])
  );
  const replacementBySourcePackageId = new Map<string, string>();
  for (const activityEvent of input.activityEvents) {
    if (activityEvent.eventType !== "source_package_replaced") {
      continue;
    }
    const replacementSourcePackageId =
      typeof activityEvent.details.replacementSourcePackageId === "string"
        ? activityEvent.details.replacementSourcePackageId
        : null;
    const replacementSourcePackage = replacementSourcePackageId
      ? sourcePackageById.get(replacementSourcePackageId)
      : null;
    if (
      replacementSourcePackage &&
      replacementSourcePackage.status !== "rejected"
    ) {
      replacementBySourcePackageId.set(
        activityEvent.subjectId,
        replacementSourcePackage.sourcePackageId
      );
    }
  }
  // Resolve only the current catalog. After a physical replacement is deleted,
  // the earlier root may still protect its recorded assembly members below.
  const activeRootSourcePackages = selectCurrentWorkspaceFiles(input.sourcePackages, input.activityEvents)
    .filter(source => source.status !== "rejected");
  const originalFileIdSources = originalPhysicalSourceIds(input.activityEvents);
  const resolvedRoots = new Set<string>();
  const references = new Map<
    string,
    { sourcePackageId: string; referencingSourcePackageId: string; historicalAssemblyId?: string }
  >();
  const addReference = (
    sourcePackageId: string,
    referencingSourcePackageId: string,
    historicalAssemblyId?: string
  ): void => {
    if (
      sourcePackageId === referencingSourcePackageId ||
      !sourcePackageById.has(sourcePackageId) ||
      !sourcePackageById.has(referencingSourcePackageId)
    ) {
      return;
    }
    const key = `${sourcePackageId}\u0000${referencingSourcePackageId}`;
    // A live edge always takes priority over an earlier assembly of the same root.
    if (!references.has(key)) references.set(key, {sourcePackageId, referencingSourcePackageId, historicalAssemblyId});
  };

  const analysis = createWorkspaceDependencyAnalysis(input.xmlSchemaProfile, literalResourceUnits(input.activityEvents));
  for (const rootSourcePackage of activeRootSourcePackages) {
    let resolution: WorkspaceDependencySourceResolution;
    try {
      if (
        analysis.references(rootSourcePackage).length === 0
      ) {
        continue;
      }
      resolution = resolveWorkspaceDependencySourcePackages({
        rootSourcePackage,
        workspaceSourcePackages: activeRootSourcePackages,
        originalFileIds: originalFileIdSources.has(rootSourcePackage.sourcePackageId),
        xmlSchemaProfile: input.xmlSchemaProfile,
        analysis
      });
    } catch {
      continue;
    }
    if (resolution.status !== "resolved") {
      continue;
    }
    resolvedRoots.add(rootSourcePackage.sourcePackageId);
    for (const dependencySourcePackage of resolution.sourcePackages) {
      addReference(
        dependencySourcePackage.sourcePackageId,
        rootSourcePackage.sourcePackageId
      );
    }
  }

  const latestDependencyAssemblyByRootSourcePackageId = new Map<
    string,
    WorkspaceActivityEvent
  >();
  for (const activityEvent of [...input.activityEvents].sort(
    (left, right) =>
      left.occurredAt.localeCompare(right.occurredAt) ||
      left.activityEventId.localeCompare(right.activityEventId)
  )) {
    if (
      activityEvent.eventType !== "source_package_assembled" ||
      activityEvent.details.assemblyMode !== "workspace_dependencies" ||
      typeof activityEvent.details.rootSourcePackageId !== "string" ||
      !Array.isArray(activityEvent.details.sourcePackages)
    ) {
      continue;
    }
    latestDependencyAssemblyByRootSourcePackageId.set(
      activityEvent.details.rootSourcePackageId,
      activityEvent
    );
  }
  for (const [
    recordedRootSourcePackageId,
    activityEvent
  ] of latestDependencyAssemblyByRootSourcePackageId) {
    if (replacementBySourcePackageId.has(recordedRootSourcePackageId)) {
      continue;
    }
    if (!sourcePackageById.has(recordedRootSourcePackageId)) {
      continue;
    }
    const members = activityEvent.details.sourcePackages;
    if (!Array.isArray(members)) {
      continue;
    }
    for (const member of members) {
      if (
        !member ||
        typeof member !== "object" ||
        !("sourcePackageId" in member) ||
        typeof member.sourcePackageId !== "string" ||
        member.sourcePackageId === recordedRootSourcePackageId
      ) {
        continue;
      }
      addReference(member.sourcePackageId, recordedRootSourcePackageId,
        resolvedRoots.has(recordedRootSourcePackageId) ? activityEvent.subjectId : undefined);
    }
  }

  return [...references.values()].sort((left, right) =>
    `${left.sourcePackageId}:${left.referencingSourcePackageId}`.localeCompare(
      `${right.sourcePackageId}:${right.referencingSourcePackageId}`
    )
  );
};
