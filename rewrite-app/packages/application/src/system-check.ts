import type { SystemCheckChoice, SystemCheckReport } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { SystemCheckPort } from "./ports/workspace-write-contracts.js";
import { requireSourcePackage } from "./source-package-scope.js";
import type { SystemCheckCatalog } from "./system-check-catalog.js";
import type { SystemCheckReports } from "./system-check-reports.js";
import type { WorkspaceActivity } from "./workspace-activity.js";
import { requireWorkspace } from "./workspace-scope.js";

type SystemCheckDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getSourcePackageById"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listSourcePackagesByWorkspace"
    | "listTenants"
    | "listWorkspaceActivityEventsByWorkspace"
    | "listWorkspacesByTenantId"
  >;
  now: () => string;
  idGenerator: () => string;
  systemCheckCatalog: SystemCheckCatalog;
  formatLegacySystemCheckDate: SystemCheckReports["formatLegacySystemCheckDate"];
  normalizeSystemCheckReportEntries: SystemCheckReports["normalizeSystemCheckReportEntries"];
  recordWorkspaceActivity: WorkspaceActivity["recordWorkspaceActivity"];
};

export function createSystemCheck(dependencies: SystemCheckDependencies): SystemCheckPort {
  const {
    repository,
    now,
    idGenerator,
    systemCheckCatalog,
    formatLegacySystemCheckDate,
    normalizeSystemCheckReportEntries,
    recordWorkspaceActivity
  } = dependencies;
  const {
    currentSystemCheckFiles,
    liveSystemCheckPackages,
    listWorkspaceSystemChecks,
    requireWorkspaceSystemCheck
  } = systemCheckCatalog;

  return {
    async listSystemCheckChoices(input) {
      const scopes = input.scopes ?? (await Promise.all(
        (await repository.listTenants()).filter(tenant => tenant.status === "active").map(async tenant =>
          (await repository.listWorkspacesByTenantId(tenant.tenantId))
            .filter(workspace => workspace.status === "active")
            .map(workspace => ({ tenantKey: tenant.tenantKey, workspaceKey: workspace.workspaceKey }))
        )
      )).flat();
      const choices: SystemCheckChoice[] = [];
      for (const scope of scopes) {
        const workspace = await requireWorkspace(repository, scope.tenantKey, scope.workspaceKey);
        const packages = (await repository.listSourcePackagesByWorkspace(workspace.tenantId, workspace.workspaceId))
          .filter(item => item.status === "accepted")
          .sort((left, right) => right.uploadedAt.localeCompare(left.uploadedAt));
        const events = await repository.listWorkspaceActivityEventsByWorkspace(workspace.tenantId,workspace.workspaceId);
        const seen = new Set<string>();
        for (const {metadata} of currentSystemCheckFiles(packages, events)) {
          seen.add(metadata.identifier.toUpperCase());
          choices.push({...scope,checkId:metadata.identifier,displayLabel:metadata.label || metadata.identifier,description:metadata.description});
        }
        for (const source of packages) {
          for (const check of source.contentStructure?.systemCheckEntries ?? []) {
            const key = check.checkId.toUpperCase();
            if (seen.has(key)) continue;
            seen.add(key);
            // Selection needs metadata only, never report keys, definitions,
            // Player HTML or any runtime/release snapshots.
            choices.push({ ...scope, checkId: check.checkId,
              displayLabel: check.displayLabel, description: check.description ?? "" });
          }
        }
      }
      return choices.sort((left, right) => left.tenantKey.localeCompare(right.tenantKey) ||
        left.workspaceKey.localeCompare(right.workspaceKey) || left.checkId.localeCompare(right.checkId));
    },
    async listSystemChecks(input) {
      return listWorkspaceSystemChecks(input);
    },
    async getSystemCheck(input) {
      return requireWorkspaceSystemCheck(input);
    },
    async saveSystemCheckReport(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const systemCheck = await requireWorkspaceSystemCheck(input);
      if (!systemCheck.canSave) {
        throw new FirstSliceError(
          409,
          "system_check_report_saving_disabled",
          `System check '${systemCheck.checkId}' does not allow reports to be saved.`
        );
      }
      const sourcePackage = await requireSourcePackage(
        repository,
        systemCheck.sourcePackageId
      );
      const [currentSources, currentEvents] = await Promise.all([
        repository.listSourcePackagesByWorkspace(workspace.tenantId,workspace.workspaceId),
        repository.listWorkspaceActivityEventsByWorkspace(workspace.tenantId,workspace.workspaceId)
      ]);
      const live = await liveSystemCheckPackages(workspace,currentSources,currentEvents);
      const definitionSource = live.packages.find(source => source.sourcePackageId === systemCheck.sourcePackageId) ?? sourcePackage;
      const storedDefinition = definitionSource.contentStructure?.systemCheckEntries?.find(
        entry => entry.checkId.toUpperCase() === systemCheck.checkId.toUpperCase()
      );
      if (
        !input.authenticatedLoginName &&
        (!storedDefinition?.saveKey ||
          storedDefinition.saveKey.toUpperCase() !==
            String(input.keyPhrase ?? "").trim().toUpperCase())
      ) {
        throw new FirstSliceError(
          403,
          "system_check_save_key_invalid",
          "The system-check report key is invalid."
        );
      }
      const createdAt = now();
      const systemCheckReportId = idGenerator();
      const report: SystemCheckReport = {
        systemCheckReportId,
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        sourcePackageId: systemCheck.sourcePackageId,
        originalFileName: `report_${systemCheckReportId}.json`,
        fileModifiedAt: createdAt,
        sourceDate: formatLegacySystemCheckDate(createdAt),
        checkId: systemCheck.checkId,
        checkLabel: systemCheck.displayLabel,
        title:
          String(input.authenticatedLoginName ?? input.title ?? "").trim() ||
          systemCheck.displayLabel,
        responses: input.responses ?? "",
        environment: normalizeSystemCheckReportEntries(
          "environment",
          input.environment
        ),
        network: normalizeSystemCheckReportEntries("network", input.network),
        questionnaire: normalizeSystemCheckReportEntries(
          "questionnaire",
          input.questionnaire
        ),
        unit: normalizeSystemCheckReportEntries("unit", input.unit),
        createdAt
      };
      await recordWorkspaceActivity({
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "system_check_report_saved",
        subjectType: "system_check_report",
        subjectId: report.systemCheckReportId,
        summary: `System-check report '${report.title}' saved for '${report.checkId}'.`,
        details: { report }
      });
      return report;
    }
  };
}
