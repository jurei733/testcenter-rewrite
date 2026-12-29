import type { SourcePackage, Workspace, WorkspaceActivityEvent } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import { originalPhysicalSourceIds } from "./original-workspace-content-type.js";
import type { OriginalRosterDuplicate } from "./original-workspace-file-report.js";
import { collectTesttakersRosterIdentityValues } from "./roster/participant-roster-source.js";
import { readStandaloneTestcenterFileIdentity } from "./source/testcenter-identity.js";
import { readStandaloneVeronaPlayerResourceId } from "./source/workspace-file-projection.js";
import { selectCurrentWorkspaceFiles } from "./workspace-file-catalog.js";
import { readWorkspaceFileSnapshot } from "./workspace-file-snapshot.js";

import type {WorkspaceUploadBatch} from './workspace-upload-batch.js';

type SourceIdentityChecksDependencies = {
  repository: Pick<FirstSliceRepository,
    | "listSourcePackagesByWorkspace"
    | "listWorkspaceActivityEventsByWorkspace"
    | "listWorkspacesByTenantId"
    | "readWorkspaceFileSnapshot"
  >;
};

export function createSourceIdentityChecks(dependencies: SourceIdentityChecksDependencies) {
  const { repository } = dependencies;

  const assertTenantTesttakersIdentitiesAvailable = async (input: {
    workspace: Workspace;
    sourcePackage: SourcePackage;
    excludedSourcePackageIds?: string[];
    nativeReport?: boolean;
    batch?: WorkspaceUploadBatch;
  }): Promise<void> => {
    const incomingIdentities = collectTesttakersRosterIdentityValues(
      input.sourcePackage
    );
    if (!incomingIdentities) {
      return;
    }

    const excludedSourcePackageIds = new Set(
      input.excludedSourcePackageIds ?? []
    );
    const tenantWorkspaces = (
      await repository.listWorkspacesByTenantId(input.workspace.tenantId)
    ).sort((left, right) => left.workspaceKey.localeCompare(right.workspaceKey));
    const workspaceSources = await Promise.all(
      tenantWorkspaces.map(async workspace => {
        const {sourcePackages, activityEvents} = await input.batch?.identityFiles(workspace)
          ?? await readWorkspaceFileSnapshot(repository, workspace, 'identity-checks');
        const sourcePackageById = new Map(
          sourcePackages.map(sourcePackage => [
            sourcePackage.sourcePackageId,
            sourcePackage
          ])
        );
        // A removed physical file (including a deleted replacement) must not
        // reserve logins through its retained history. Use the same selection
        // as the catalog and login reader, including failed-import recovery.
        const physical = originalPhysicalSourceIds(activityEvents);
        const current = new Set(selectCurrentWorkspaceFiles(sourcePackages, activityEvents)
          .map(source => source.sourcePackageId));
        const generatedSourcePackageIds = new Set(activityEvents
          .filter(event => event.eventType === "source_package_assembled")
          .map(event => event.subjectId));
        const replacementLineageExcludedSourcePackageIds = new Set<string>();
        const supersededSourcePackageIds = new Set<string>();
        for (const activityEvent of activityEvents) {
          if (activityEvent.eventType !== "source_package_replaced") {
            continue;
          }
          const replacementSourcePackageId =
            typeof activityEvent.details.replacementSourcePackageId === "string"
              ? activityEvent.details.replacementSourcePackageId
              : null;
          if (
            replacementSourcePackageId &&
            excludedSourcePackageIds.has(replacementSourcePackageId)
          ) {
            replacementLineageExcludedSourcePackageIds.add(
              activityEvent.subjectId
            );
          }
          if (
            replacementSourcePackageId &&
            sourcePackageById.get(replacementSourcePackageId)?.status ===
              "accepted"
          ) {
            supersededSourcePackageIds.add(activityEvent.subjectId);
          }
        }
        return sourcePackages
          .filter(
            sourcePackage =>
              sourcePackage.status !== "rejected" &&
              (!physical.has(sourcePackage.sourcePackageId) || current.has(sourcePackage.sourcePackageId)) &&
              !excludedSourcePackageIds.has(sourcePackage.sourcePackageId) &&
              !replacementLineageExcludedSourcePackageIds.has(
                sourcePackage.sourcePackageId
              ) &&
              !generatedSourcePackageIds.has(sourcePackage.sourcePackageId) &&
              !supersededSourcePackageIds.has(sourcePackage.sourcePackageId)
          )
          .sort(
            (left, right) =>
              left.fileName.localeCompare(right.fileName) ||
              left.sourcePackageId.localeCompare(right.sourcePackageId)
          )
          .map(sourcePackage => ({ workspace, sourcePackage, physical: physical.has(sourcePackage.sourcePackageId) }));
      })
    );

    const nativeDuplicates: OriginalRosterDuplicate[] = [];
    for (const { workspace, sourcePackage, physical } of workspaceSources.flat()) {
      const existingIdentities = input.batch
        ? input.batch.readIdentities(sourcePackage)
        : collectTesttakersRosterIdentityValues(sourcePackage);
      if (!existingIdentities) {
        continue;
      }
      // XMLFileTesttakers reports the incoming names in declaration order,
      // logins before groups for each physical file. Only the native intake
      // receives the locations. Ordinary package errors remain fail-fast.
      if (input.nativeReport && physical && sourcePackage.fileName.startsWith('Testtakers/')) {
        const location = {
          fileName: sourcePackage.fileName.slice('Testtakers/'.length),
          ...(workspace.workspaceId === input.workspace.workspaceId ? {} : {workspaceName: workspace.displayName})
        };
        for (const [key, value] of incomingIdentities.loginNames) {
          if (existingIdentities.loginNames.has(key)) nativeDuplicates.push({kind: 'login', value, ...location});
        }
        // The physical Group ID comparison is exact. Database lookup uses
        // a separate collation and login uniqueness remains case-insensitive.
        for (const value of incomingIdentities.exactGroupIds.keys()) {
          if (existingIdentities.exactGroupIds.has(value)) nativeDuplicates.push({kind: 'group', value, ...location});
        }
        continue;
      }
      for (const [normalizedLoginName, loginName] of
        incomingIdentities.loginNames) {
        const existingLoginName =
          existingIdentities.loginNames.get(normalizedLoginName);
        if (existingLoginName) {
          throw new FirstSliceError(
            409,
            "source_package_testtakers_login_duplicate",
            `Testtakers login '${loginName}' is already declared in '${sourcePackage.fileName}' on workspace '${workspace.displayName}'. Login names must be unique case-insensitively across a tenant.`,
            {
              loginName,
              existingLoginName,
              conflictingSourcePackageId: sourcePackage.sourcePackageId,
              conflictingFileName: sourcePackage.fileName,
              conflictingWorkspaceKey: workspace.workspaceKey,
              sameWorkspace:
                workspace.workspaceId === input.workspace.workspaceId
            }
          );
        }
      }
      for (const [comparisonKey, groupId] of incomingIdentities.groupIds) {
        const existingGroupId = existingIdentities.groupIds.get(comparisonKey);
        if (existingGroupId) {
          throw new FirstSliceError(
            409,
            "source_package_testtakers_group_duplicate",
            `Testtakers group '${groupId}' is already declared in '${sourcePackage.fileName}' on workspace '${workspace.displayName}'. Group ids must be unique case-insensitively across a tenant.`,
            {
              groupId,
              existingGroupId,
              conflictingSourcePackageId: sourcePackage.sourcePackageId,
              conflictingFileName: sourcePackage.fileName,
              conflictingWorkspaceKey: workspace.workspaceKey,
              sameWorkspace:
                workspace.workspaceId === input.workspace.workspaceId
            }
          );
        }
      }
    }
    if (nativeDuplicates.length) {
      throw new FirstSliceError(409, `source_package_testtakers_${nativeDuplicates[0]!.kind}_duplicate`,
        'Testtakers identities are already in use.', {nativeDuplicates});
    }
  };

  const assertWorkspaceSourcePackageIdentitiesAvailable = async (input: {
    workspace: Workspace;
    sourcePackage: SourcePackage;
    excludedSourcePackageIds?: string[];
    sourcePackages?: SourcePackage[];
    activityEvents?: WorkspaceActivityEvent[];
  }): Promise<void> => {
    const [sourcePackages, activityEvents] =
      input.sourcePackages && input.activityEvents
        ? [input.sourcePackages, input.activityEvents]
        : await Promise.all([
            repository.listSourcePackagesByWorkspace(
              input.workspace.tenantId,
              input.workspace.workspaceId
            ),
            repository.listWorkspaceActivityEventsByWorkspace(
              input.workspace.tenantId,
              input.workspace.workspaceId
            )
          ]);
    const sourcePackageById = new Map(
      sourcePackages.map(sourcePackage => [
        sourcePackage.sourcePackageId,
        sourcePackage
      ])
    );
    const excludedSourcePackageIds = new Set(
      input.excludedSourcePackageIds ?? []
    );
    for (const event of activityEvents) {
      if (event.eventType === 'workspace_file_removed') excludedSourcePackageIds.add(event.subjectId);
    }
    const replacementEdges = activityEvents.flatMap(activityEvent => {
      if (activityEvent.eventType !== "source_package_replaced") {
        return [];
      }
      const replacementSourcePackageId =
        typeof activityEvent.details.replacementSourcePackageId === "string"
          ? activityEvent.details.replacementSourcePackageId
          : null;
      return replacementSourcePackageId
        ? [
            {
              replacedSourcePackageId: activityEvent.subjectId,
              replacementSourcePackageId
            }
          ]
        : [];
    });
    let foundExcludedAncestor = true;
    while (foundExcludedAncestor) {
      foundExcludedAncestor = false;
      for (const replacementEdge of replacementEdges) {
        if (
          excludedSourcePackageIds.has(
            replacementEdge.replacementSourcePackageId
          ) &&
          !excludedSourcePackageIds.has(
            replacementEdge.replacedSourcePackageId
          )
        ) {
          excludedSourcePackageIds.add(
            replacementEdge.replacedSourcePackageId
          );
          foundExcludedAncestor = true;
        }
      }
    }
    const supersededSourcePackageIds = new Set(
      replacementEdges.flatMap(replacementEdge =>
        sourcePackageById.get(replacementEdge.replacementSourcePackageId)
          ?.status === "accepted"
          ? [replacementEdge.replacedSourcePackageId]
          : []
      )
    );
    const existingFileNameCandidates = sourcePackages.filter(
      sourcePackage =>
        !excludedSourcePackageIds.has(sourcePackage.sourcePackageId)
    );
    const existingIdentityCandidates = existingFileNameCandidates.filter(
      sourcePackage =>
        sourcePackage.status !== "rejected" &&
        !supersededSourcePackageIds.has(sourcePackage.sourcePackageId)
    );

    const duplicateFileName = existingFileNameCandidates.find(
      existingSourcePackage =>
        existingSourcePackage.fileName.trim().toLowerCase() ===
        input.sourcePackage.fileName.toLowerCase()
    );
    if (duplicateFileName) {
      throw new FirstSliceError(
        409,
        "source_package_file_name_duplicate",
        `Source package file name '${input.sourcePackage.fileName}' already exists. Create a replacement for source package '${duplicateFileName.sourcePackageId}' to preserve its version history.`
      );
    }

    const testcenterFileIdentity = readStandaloneTestcenterFileIdentity(
      input.sourcePackage
    );
    const duplicateIdentity = testcenterFileIdentity
      ? existingIdentityCandidates.find(existingSourcePackage => {
          const existingIdentity =
            readStandaloneTestcenterFileIdentity(existingSourcePackage);
          return (
            existingIdentity?.fileType === testcenterFileIdentity.fileType &&
            existingIdentity.id.toUpperCase() ===
              testcenterFileIdentity.id.toUpperCase()
          );
        })
      : null;
    if (testcenterFileIdentity && duplicateIdentity) {
      const normalizedFileType = testcenterFileIdentity.fileType.toLowerCase();
      const identityConflict =
        testcenterFileIdentity.source === "roster"
          ? "A Testtakers roster with the same case-insensitive group and login assignments already exists"
          : `${testcenterFileIdentity.fileType} id '${testcenterFileIdentity.id}' already exists`;
      throw new FirstSliceError(
        409,
        `source_package_${normalizedFileType}_id_duplicate`,
        `${identityConflict} in source package '${duplicateIdentity.fileName}'. Create a replacement for source package '${duplicateIdentity.sourcePackageId}' to preserve its version history.`
      );
    }

    const veronaPlayerResourceId = readStandaloneVeronaPlayerResourceId(
      input.sourcePackage
    );
    const duplicateVeronaPlayer = veronaPlayerResourceId
      ? existingIdentityCandidates.find(existingSourcePackage => {
          const existingResourceId =
            readStandaloneVeronaPlayerResourceId(existingSourcePackage);
          return (
            existingResourceId?.toUpperCase() ===
            veronaPlayerResourceId.toUpperCase()
          );
        })
      : null;
    if (veronaPlayerResourceId && duplicateVeronaPlayer) {
      throw new FirstSliceError(
        409,
        "source_package_resource_id_duplicate",
        `Verona player resource id '${veronaPlayerResourceId}' already exists in source package '${duplicateVeronaPlayer.fileName}'. Create a replacement for source package '${duplicateVeronaPlayer.sourcePackageId}' to preserve its version history.`
      );
    }
  };

  return {
    assertTenantTesttakersIdentitiesAvailable,
    assertWorkspaceSourcePackageIdentitiesAvailable
  };
}

export type SourceIdentityChecks = ReturnType<typeof createSourceIdentityChecks>;
