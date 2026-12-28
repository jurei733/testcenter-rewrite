import type {
  ContentRelease,
  SourcePackage,
  SourcePackageSystemCheckEntry,
  Workspace,
  WorkspaceActivityEvent,
  WorkspaceSystemCheck
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { projectOriginalWorkspaceFile } from "./source/workspace-file-projection.js";
import { buildWorkspaceFileCatalog, selectCurrentWorkspaceFiles } from "./workspace-file-catalog.js";
import type { createWorkspaceFileRuntime } from "./workspace-file-runtime.js";
import { requireWorkspace } from "./workspace-scope.js";

type SystemCheckCatalogDependencies = {
  repository: Pick<FirstSliceRepository,
    "getTenantByKey" | "getWorkspaceByScope" | "listSourcePackagesByWorkspace" | "listWorkspaceActivityEventsByWorkspace"
  >;
  workspaceFiles: Pick<ReturnType<typeof createWorkspaceFileRuntime>, "read">;
  listRuntimeContentReleases: (tenantId: string, workspaceId: string) => Promise<ContentRelease[]>;
  projectWorkspaceFile: typeof projectOriginalWorkspaceFile;
};

export function createSystemCheckCatalog(dependencies: SystemCheckCatalogDependencies) {
  const {
    repository,
    workspaceFiles,
    listRuntimeContentReleases,
    projectWorkspaceFile
  } = dependencies;

  const currentSystemCheckFiles = (sources: SourcePackage[], events: WorkspaceActivityEvent[]) => {
    const nativeIds = new Set(events.flatMap(event =>
      event.eventType === 'source_package_created' && event.details.intakeMode === 'workspace_file' ? [event.subjectId] :
      event.eventType === 'source_package_replaced' && event.details.replacementMode === 'workspace_file' &&
        typeof event.details.replacementSourcePackageId === 'string' ? [event.details.replacementSourcePackageId] : []));
    const physical = selectCurrentWorkspaceFiles(sources, events).filter(source => nativeIds.has(source.sourcePackageId) &&
      source.status !== 'rejected' && /\.xml$/i.test(source.fileName) && projectWorkspaceFile(source).fileType === 'SysCheck');
    const metadata = buildWorkspaceFileCatalog(physical.map(projectWorkspaceFile)).items;
    return physical.map(source => ({source, metadata: metadata.find(file => file.sourcePackageId === source.sourcePackageId)!.metadata}));
  };

  const liveSystemCheckPackages = async (workspace: Workspace, sources: SourcePackage[], events: WorkspaceActivityEvent[]) => {
    const files = currentSystemCheckFiles(sources, events);
    if (!files.length) return {files, packages: [] as SourcePackage[]};
    const current = await workspaceFiles.read(workspace);
    const snapshot = current.compilation?.runtimeSnapshot;
    const packages = files.flatMap(({source,metadata}) => {
      const definition = snapshot?.systemCheckEntries?.find(check => check.checkId.toUpperCase() === metadata.identifier.toUpperCase());
      return definition ? [{...source, contentStructure: {bookletEntries: [],
        playerEntries: snapshot?.playerEntries, systemCheckEntries: [definition]}}] : [];
    });
    return {files, packages};
  };

  const listWorkspaceSystemChecks = async (input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<WorkspaceSystemCheck[]> => {
    const workspace = await requireWorkspace(
      repository,
      input.tenantKey,
      input.workspaceKey
    );
    const [allSources, events] = await Promise.all([
      repository.listSourcePackagesByWorkspace(workspace.tenantId, workspace.workspaceId),
      repository.listWorkspaceActivityEventsByWorkspace(workspace.tenantId, workspace.workspaceId)
    ]);
    const live = await liveSystemCheckPackages(workspace, allSources, events);
    const liveIds = new Set(live.files.map(file => file.metadata.identifier.toUpperCase()));
    const sourcePackages = [...live.packages, ...allSources.filter(source => source.status === 'accepted')
      .sort((left,right) => right.uploadedAt.localeCompare(left.uploadedAt)).map(source => ({...source,
        contentStructure: source.contentStructure ? {...source.contentStructure,
          systemCheckEntries: source.contentStructure.systemCheckEntries?.filter(check => !liveIds.has(check.checkId.toUpperCase()))} : null}))];
    const releases = (await listRuntimeContentReleases(workspace.tenantId, workspace.workspaceId))
      .sort((left,right) => (right.activatedAt ?? right.createdAt).localeCompare(left.activatedAt ?? left.createdAt));
    const resolveUnit = (
      systemCheck: SourcePackageSystemCheckEntry,
      sourcePackage: SourcePackage
    ): WorkspaceSystemCheck["unit"] => {
      if (!systemCheck.unitKey) {
        return null;
      }
      if (
        systemCheck.unitEntry &&
        systemCheck.unitEntry.unitKey.toUpperCase() ===
          systemCheck.unitKey.toUpperCase()
      ) {
        const player = sourcePackage.contentStructure?.playerEntries?.find(
          entry => entry.playerKey === systemCheck.unitEntry?.playerKey
        );
        return {
          unitKey: systemCheck.unitEntry.unitKey,
          displayLabel: systemCheck.unitEntry.displayLabel,
          ...(systemCheck.unitEntry.playerKey
            ? { playerKey: systemCheck.unitEntry.playerKey }
            : {}),
          ...(player?.html ? { playerHtml: player.html } : {}),
          ...(systemCheck.unitEntry.unitDefinition
            ? { unitDefinition: systemCheck.unitEntry.unitDefinition }
            : {}),
          ...(systemCheck.unitEntry.unitDefinitionType
            ? {
                unitDefinitionType:
                  systemCheck.unitEntry.unitDefinitionType
              }
            : {})
        };
      }
      for (const release of releases) {
        for (const booklet of release.runtimeSnapshot.bookletEntries) {
          const unit = booklet.unitEntries.find(
            entry => entry.unitKey.toUpperCase() === systemCheck.unitKey?.toUpperCase()
          );
          if (unit) {
            const player = release.runtimeSnapshot.playerEntries?.find(
              entry => entry.playerKey === unit.playerKey
            );
            return {
              unitKey: unit.unitKey,
              displayLabel: unit.displayLabel,
              ...(unit.playerKey ? { playerKey: unit.playerKey } : {}),
              ...(player?.html ? { playerHtml: player.html } : {}),
              ...(unit.unitDefinition
                ? { unitDefinition: unit.unitDefinition }
                : {}),
              ...(unit.unitDefinitionType
                ? { unitDefinitionType: unit.unitDefinitionType }
                : {})
            };
          }
        }
      }
      const orderedPackages = [
        sourcePackage,
        ...sourcePackages.filter(
          candidate => candidate.sourcePackageId !== sourcePackage.sourcePackageId
        )
      ];
      for (const candidate of orderedPackages) {
        for (const booklet of candidate.contentStructure?.bookletEntries ?? []) {
          const unit = booklet.unitEntries.find(
            entry => entry.unitKey.toUpperCase() === systemCheck.unitKey?.toUpperCase()
          );
          if (unit) {
            const player = candidate.contentStructure?.playerEntries?.find(
              entry => entry.playerKey === unit.playerKey
            );
            return {
              unitKey: unit.unitKey,
              displayLabel: unit.displayLabel,
              ...(unit.playerKey ? { playerKey: unit.playerKey } : {}),
              ...(player?.html ? { playerHtml: player.html } : {}),
              ...(unit.unitDefinition
                ? { unitDefinition: unit.unitDefinition }
                : {}),
              ...(unit.unitDefinitionType
                ? { unitDefinitionType: unit.unitDefinitionType }
                : {})
            };
          }
        }
      }
      return {
        unitKey: systemCheck.unitKey,
        displayLabel: systemCheck.unitKey
      };
    };
    const byCheckId = new Map<string, WorkspaceSystemCheck>();
    for (const sourcePackage of sourcePackages) {
      for (const systemCheck of sourcePackage.contentStructure?.systemCheckEntries ?? []) {
        const normalizedId = systemCheck.checkId.toUpperCase();
        if (byCheckId.has(normalizedId)) {
          continue;
        }
        const {
          saveKey: _saveKey,
          unitEntry: _unitEntry,
          ...publicDefinition
        } = systemCheck;
        byCheckId.set(normalizedId, {
          ...publicDefinition,
          sourcePackageId: sourcePackage.sourcePackageId,
          canSave: Boolean(systemCheck.saveKey),
          unit: resolveUnit(systemCheck, sourcePackage)
        });
      }
    }
    return Array.from(byCheckId.values()).sort((left, right) =>
      left.checkId.localeCompare(right.checkId)
    );
  };

  const requireWorkspaceSystemCheck = async (input: {
    tenantKey: string;
    workspaceKey: string;
    checkId: string;
  }): Promise<WorkspaceSystemCheck> => {
    const systemCheck = (await listWorkspaceSystemChecks(input)).find(
      item => item.checkId.toUpperCase() === input.checkId.trim().toUpperCase()
    );
    if (!systemCheck) {
      throw new FirstSliceError(
        404,
        "system_check_not_found",
        `System check '${input.checkId}' was not found in workspace '${input.workspaceKey}'.`
      );
    }
    return systemCheck;
  };

  return {
    currentSystemCheckFiles,
    liveSystemCheckPackages,
    listWorkspaceSystemChecks,
    requireWorkspaceSystemCheck
  };
}

export type SystemCheckCatalog = ReturnType<typeof createSystemCheckCatalog>;
