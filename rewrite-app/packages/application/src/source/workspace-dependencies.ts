import type { ImportJobDiagnostic, SourcePackage } from "@testcenter-rewrite-app/domain";
import { normalizeZipEntryPath } from "../archive/archive-input.js";
import type { TestcenterBookletUnitReference } from "../xml/booklet-unit-references.js";
import { createImportDiagnostic } from "../import-diagnostic.js";
import type { XmlSchemaProfile } from "../original-xml-schema.js";
import { readStandaloneTestcenterFileIdentity } from "./testcenter-identity.js";
import { projectWorkspaceDependencyCandidate } from "./workspace-dependency-candidates.js";
import type {
  WorkspaceDependencyAnalysis,
  WorkspaceDependencyCandidate
} from "./workspace-dependency-candidates.js";
import { createWorkspaceDependencySelectionRevision } from "./workspace-dependency-revision.js";
import { sourceUpper } from "../workspace-file-catalog.js";
import {
  collectLooseSchemaDeclaredBookletUnitReferences,
  collectLooseSourcePackageDependencyReferences,
  normalizeManifestUriPathToken,
  workspaceDependencyReferenceKeys
} from "./workspace-references.js";

export type OriginalRosterDependencyChoice = {
  rootSourcePackageId: string;
  referencingSourcePackageId: string;
  reference: string;
  selectedSourcePackageId: string;
};

export type WorkspaceDependencySourceResolution =
  | { status: "not_applicable" }
  | { status: "resolved"; sourcePackages: SourcePackage[] }
  | { status: "blocked"; diagnostic: ImportJobDiagnostic };

export const resolveWorkspaceDependencySourcePackages = (input: {
  rootSourcePackage: SourcePackage;
  workspaceSourcePackages: SourcePackage[];
  dependencySourcePackageIds?: string[];
  dependencySelectionRevision?: string;
  originalFileIds?: boolean;
  xmlSchemaProfile: XmlSchemaProfile;
  analysis?: WorkspaceDependencyAnalysis;
  originalRosterChoices?: ReadonlyMap<string,OriginalRosterDependencyChoice | null>;
}): WorkspaceDependencySourceResolution => {
  const references = input.analysis?.references ?? ((source: SourcePackage, originalFileIds?: boolean) =>
    collectLooseSourcePackageDependencyReferences(source, originalFileIds, input.xmlSchemaProfile));
  const rootReferences = references(
    input.rootSourcePackage,
    input.originalFileIds
  );
  if (rootReferences.length === 0) {
    return { status: "not_applicable" };
  }

  const candidates = input.workspaceSourcePackages
    .filter(
      sourcePackage =>
        sourcePackage.sourcePackageId !== input.rootSourcePackage.sourcePackageId &&
        sourcePackage.sourceDocument
    )
    .map(sourcePackage => input.analysis
      ? input.analysis.candidate(sourcePackage, input.originalFileIds)
      : projectWorkspaceDependencyCandidate(sourcePackage, input.originalFileIds))
    .filter((candidate): candidate is WorkspaceDependencyCandidate => candidate !== null);

  const requestedDependencySourcePackageIds =
    input.dependencySourcePackageIds ?? [];
  const dependencySelectionRevision =
    createWorkspaceDependencySelectionRevision(
      input.rootSourcePackage.sourcePackageId,
      candidates.map(candidate => candidate.sourcePackage.sourcePackageId)
    );
  if (
    requestedDependencySourcePackageIds.length > 0 &&
    input.dependencySelectionRevision !== dependencySelectionRevision
  ) {
    return {
      status: "blocked",
      diagnostic: createImportDiagnostic(
        "source_document_workspace_dependency_selection_stale",
        `The workspace files changed after the dependency candidates for '${input.rootSourcePackage.fileName}' were loaded. Refresh the failed import and choose from the current candidates.`,
        "error",
        {
          rootSourcePackageId: input.rootSourcePackage.sourcePackageId,
          selectedDependencySourcePackageIds:
            requestedDependencySourcePackageIds,
          dependencySelectionRevision
        }
      )
    };
  }
  const requestedDependencySourcePackageIdSet = new Set(
    requestedDependencySourcePackageIds
  );
  const availableCandidateSourcePackageIds = new Set(
    candidates.map(candidate => candidate.sourcePackage.sourcePackageId)
  );
  const unavailableSelections = requestedDependencySourcePackageIds.filter(
    sourcePackageId => !availableCandidateSourcePackageIds.has(sourcePackageId)
  );
  if (unavailableSelections.length > 0) {
    return {
      status: "blocked",
      diagnostic: createImportDiagnostic(
        "source_document_workspace_dependency_selection_invalid",
        `Selected workspace dependencies are unavailable for '${input.rootSourcePackage.fileName}': ${unavailableSelections.join(", ")}. Refresh the workspace files and choose an advertised candidate.`,
        "error",
        {
          rootSourcePackageId: input.rootSourcePackage.sourcePackageId,
          selectedDependencySourcePackageIds:
            requestedDependencySourcePackageIds,
          unavailableDependencySourcePackageIds: unavailableSelections
        }
      )
    };
  }
  const consumedDependencySourcePackageIds = new Set<string>();

  const selected = new Map<string, SourcePackage>([
    [input.rootSourcePackage.sourcePackageId, input.rootSourcePackage]
  ]);
  const pending: Array<{source:SourcePackage;choice?:OriginalRosterDependencyChoice}> = [{source:input.rootSourcePackage}];
  const visited = new Set([JSON.stringify([input.rootSourcePackage.sourcePackageId,null])]);
  const missingReferences = new Set<string>();
  const missingTesttakersBookletReferences = new Set<string>();
  const missingBookletUnitReferences = new Map<
    string,
    TestcenterBookletUnitReference
  >();
  while (pending.length > 0) {
    const step = pending.shift();
    if (!step) {
      continue;
    }
    const currentSourcePackage = step.source;
    const recorded = input.originalRosterChoices?.get(currentSourcePackage.sourcePackageId);
    if (recorded === null) return {status:'blocked',diagnostic:createImportDiagnostic(
      'source_document_workspace_dependency_selection_stale','The saved physical definition is no longer available.','error',
      {rootSourcePackageId:input.rootSourcePackage.sourcePackageId,referencingSourcePackageId:currentSourcePackage.sourcePackageId})};
    const nativeChoice = recorded ?? step.choice;
    let strictBookletUnitReferences: Map<string, TestcenterBookletUnitReference> | undefined;
    for (const reference of references(
      currentSourcePackage,
      input.originalFileIds
    )) {
      const referenceKeys = workspaceDependencyReferenceKeys(reference);
      const exactReferenceKey = reference.trim().toLowerCase();
      const normalizedReferencePath = normalizeZipEntryPath(
        normalizeManifestUriPathToken(reference.trim().replace(/\\/g, "/"))
      ).toLowerCase();
      const normalizedReferenceBaseName =
        normalizedReferencePath.split("/").at(-1) ?? normalizedReferencePath;
      const exactFileMatches = candidates.filter(
        candidate => candidate.normalizedFileName === normalizedReferencePath
      );
      const baseFileMatches = candidates.filter(
        candidate =>
          candidate.normalizedFileBaseName === normalizedReferenceBaseName
      );
      const exactIdentifierMatches = candidates.filter(
        candidate => candidate.identifierKeys.has(exactReferenceKey)
      );
      // Never fall back to an unpadded alias for a literal native resource.
      const literal = reference !== reference.trim() && input.analysis?.literalUnits.has(currentSourcePackage.sourcePackageId);
      let matches = literal
        ? candidates.filter(candidate => sourceUpper(candidate.sourcePackage.fileName.split("/").at(-1)!) === sourceUpper(reference))
        : exactFileMatches.length > 0
          ? exactFileMatches
          : baseFileMatches.length > 0
            ? baseFileMatches
            : exactIdentifierMatches.length > 0
              ? exactIdentifierMatches
              : candidates.filter(candidate =>
                  referenceKeys.some(key => candidate.identifierKeys.has(key))
                );
      if (matches.length > 1) {
        const explicitlySelectedMatches = matches.filter(candidate =>
          requestedDependencySourcePackageIdSet.has(
            candidate.sourcePackage.sourcePackageId
          )
        );
        const nativeSelected = requestedDependencySourcePackageIds.length === 0 &&
          nativeChoice?.referencingSourcePackageId === currentSourcePackage.sourcePackageId &&
          nativeChoice.reference === reference
          ? matches.find(candidate => candidate.sourcePackage.sourcePackageId === nativeChoice.selectedSourcePackageId)
          : undefined;
        if (nativeSelected) {
          matches = [nativeSelected];
        } else if (explicitlySelectedMatches.length === 1) {
          matches = explicitlySelectedMatches;
          consumedDependencySourcePackageIds.add(
            matches[0]!.sourcePackage.sourcePackageId
          );
        } else {
          const matchingFiles = matches
            .map(
              candidate =>
                `'${candidate.sourcePackage.fileName}' (${candidate.sourcePackage.sourcePackageId})`
            )
            .sort((left, right) => left.localeCompare(right))
            .join(", ");
          return {
            status: "blocked",
            diagnostic: createImportDiagnostic(
              "source_document_workspace_dependency_ambiguous",
              `Workspace dependency '${reference}' referenced by '${currentSourcePackage.fileName}' matches multiple uploaded files: ${matchingFiles}. Select exactly one advertised candidate to continue automatic immutable dependency assembly.`,
              "error",
              {
                rootSourcePackageId: input.rootSourcePackage.sourcePackageId,
                rootFileName: input.rootSourcePackage.fileName,
                referencingSourcePackageId:
                  currentSourcePackage.sourcePackageId,
                referencingFileName: currentSourcePackage.fileName,
                dependencyReference: reference,
                selectedDependencySourcePackageIds:
                  requestedDependencySourcePackageIds,
                dependencySelectionRevision,
                candidateSourcePackages: matches.map(candidate => ({
                  sourcePackageId: candidate.sourcePackage.sourcePackageId,
                  fileName: candidate.sourcePackage.fileName
                }))
              }
            )
          };
        }
      }
      if (matches.length === 0) {
        missingReferences.add(reference);
        // The extra XML pass supplies diagnostics only for missing Units.
        strictBookletUnitReferences ??= new Map(
          collectLooseSchemaDeclaredBookletUnitReferences(currentSourcePackage).map(
            unit => [unit.unitId.toLowerCase(), unit]
          )
        );
        const missingBookletUnit = strictBookletUnitReferences.get(
          reference.trim().toLowerCase()
        );
        if (missingBookletUnit) {
          missingBookletUnitReferences.set(
            `${missingBookletUnit.bookletFileName.toLowerCase()}\u0000${missingBookletUnit.unitId.toLowerCase()}`,
            missingBookletUnit
          );
        }
        if (
          readStandaloneTestcenterFileIdentity(currentSourcePackage)
            ?.fileType === "Testtakers"
        ) {
          missingTesttakersBookletReferences.add(reference);
        }
        continue;
      }
      const dependency = matches[0]!.sourcePackage;
      if (requestedDependencySourcePackageIdSet.has(dependency.sourcePackageId)) {
        consumedDependencySourcePackageIds.add(dependency.sourcePackageId);
      }
      if (!input.originalRosterChoices?.size && selected.has(dependency.sourcePackageId)) continue;
      const visit = JSON.stringify([dependency.sourcePackageId,nativeChoice?.rootSourcePackageId ?? null]);
      if (visited.has(visit)) continue;
      visited.add(visit);
      selected.set(dependency.sourcePackageId, dependency);
      pending.push({source:dependency,choice:nativeChoice});
    }
  }

  const unusedSelections = requestedDependencySourcePackageIds.filter(
    sourcePackageId => !consumedDependencySourcePackageIds.has(sourcePackageId)
  );
  if (unusedSelections.length > 0) {
    return {
      status: "blocked",
      diagnostic: createImportDiagnostic(
        "source_document_workspace_dependency_selection_unused",
        `Selected workspace dependencies do not resolve any reference from '${input.rootSourcePackage.fileName}': ${unusedSelections.join(", ")}. Choose only candidates advertised by the failed import.`,
        "error",
        {
          rootSourcePackageId: input.rootSourcePackage.sourcePackageId,
          selectedDependencySourcePackageIds:
            requestedDependencySourcePackageIds,
          unusedDependencySourcePackageIds: unusedSelections
        }
      )
    };
  }

  if (missingReferences.size > 0) {
    if (missingTesttakersBookletReferences.size > 0) {
      return {
        status: "blocked",
        diagnostic: createImportDiagnostic(
          "source_document_testtakers_booklet_missing",
          `Testtakers file '${input.rootSourcePackage.fileName}' references missing Booklet IDs: ${[...missingTesttakersBookletReferences].join(", ")}. Upload the referenced Booklet files before importing the roster.`
        )
      };
    }
    if (missingBookletUnitReferences.size > 0) {
      const missingUnits = [...missingBookletUnitReferences.values()]
        .map(
          reference =>
            `'${reference.unitId}' for Booklet '${reference.bookletId || "unknown"}' in '${reference.bookletFileName}'`
        )
        .join(", ");
      return {
        status: "blocked",
        diagnostic: createImportDiagnostic(
          "source_document_booklet_unit_missing",
          `Original Testcenter Booklet dependencies are incomplete: ${missingUnits}. Upload the referenced Unit files before importing the Booklet.`
        )
      };
    }
    return selected.size > 1
      ? {
          status: "blocked",
          diagnostic: createImportDiagnostic(
            "source_document_workspace_dependency_incomplete",
            `Workspace dependency resolution for '${input.rootSourcePackage.fileName}' found a partial chain but could not resolve: ${[...missingReferences].join(", ")}. Upload the missing files or use explicit loose-file assembly.`
          )
        }
      : { status: "not_applicable" };
  }

  return selected.size > 1
    ? { status: "resolved", sourcePackages: [...selected.values()] }
    : { status: "not_applicable" };
};
