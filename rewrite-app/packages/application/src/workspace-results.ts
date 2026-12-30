import { MAX_DELETED_RESULT_GROUPS } from "@testcenter-rewrite-app/contracts/original-group-results";
import type {
  OriginalWorkspaceFileDeletionReport,
  SystemCheckReport,
  WorkspaceGroupResultsDeletion,
  WorkspaceSystemCheck
} from "@testcenter-rewrite-app/domain";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { FirstSliceError } from "./first-slice-error.js";
import { normalizeGroupKey } from "./group-key.js";
import { selectGroupResultsDeletion } from "./group-results-deletion.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { WorkspaceResultsPort } from "./ports/workspace-write-contracts.js";
import {
  captureOriginalSystemCheckImport,
  originalSystemCheckReportIdentity
} from "./original-system-check-report-wire.js";
import type { OriginalSystemCheckImportDocument } from "./original-system-check-report-wire.js";
import type { OriginalWorkspaceWriteAuthority } from "./original-workspace-write.js";
import type { SystemCheckReports } from "./system-check-reports.js";
import type { WorkspaceActivity } from "./workspace-activity.js";
import { requireWorkspace } from "./workspace-scope.js";

type WorkspaceResultsDependencies = {
  repository: Pick<FirstSliceRepository,
    | "deleteGroupResultsAggregate"
    | "deleteOriginalSystemCheckReportEvents"
    | "deleteWorkspaceActivityEventsByIds"
    | "getOriginalGroupResultInventory"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "saveSystemCheckReportImport"
  >;
  now: () => string;
  idGenerator: () => string;
  workspaceActivity: WorkspaceActivity;
  requireWorkspaceSystemCheck: (input: {
    tenantKey: string;
    workspaceKey: string;
    checkId: string;
  }) => Promise<WorkspaceSystemCheck>;
  systemCheckReports: Pick<SystemCheckReports,
    | "normalizeSystemCheckReportEntries"
    | "formatLegacySystemCheckDate"
    | "parseLegacySystemCheckDate"
    | "normalizeStoredSystemCheckReport"
    | "systemCheckReportMigrationContent"
    | "legacySystemCheckImportIdentityDate"
    | "readSystemCheckReportRecords"
  >;
};

export function createWorkspaceResults(dependencies: WorkspaceResultsDependencies): WorkspaceResultsPort {
  const {
    repository,
    now,
    idGenerator,
    workspaceActivity,
    requireWorkspaceSystemCheck,
    systemCheckReports
  } = dependencies;
  const { buildWorkspaceActivity, recordWorkspaceActivity } = workspaceActivity;
  const {
    normalizeSystemCheckReportEntries,
    formatLegacySystemCheckDate,
    parseLegacySystemCheckDate,
    normalizeStoredSystemCheckReport,
    systemCheckReportMigrationContent,
    legacySystemCheckImportIdentityDate,
    readSystemCheckReportRecords
  } = systemCheckReports;

  const deleteWorkspaceGroupResults = async (input: {
    tenantKey: string;
    workspaceKey: string;
    groupKeys: string[];
    legacySingleGroupActivity?: boolean;
    authority?: OriginalWorkspaceWriteAuthority;
  }): Promise<WorkspaceGroupResultsDeletion> => {
    const workspace = await requireWorkspace(
      repository,
      input.tenantKey,
      input.workspaceKey
    );
    if (input.authority && (workspace.tenantId !== input.authority.tenantId || workspace.workspaceId !== input.authority.workspaceId)) {
      throw new FirstSliceError(404, "original_workspace_not_found", "Workspace not found.");
    }
    const groupKeys = Array.from(new Set(input.groupKeys.map(groupKey => {
      const normalized = normalizeGroupKey(groupKey);
      if (input.authority && normalized !== groupKey) {
        throw new FirstSliceError(400, "group_result_group_keys_invalid", "Group keys must match the selected IDs exactly.");
      }
      return normalized;
    }))).sort();
    if (groupKeys.length === 0 || groupKeys.length > MAX_DELETED_RESULT_GROUPS) {
      throw new FirstSliceError(
        400,
        "group_result_group_keys_invalid",
        `Between 1 and ${MAX_DELETED_RESULT_GROUPS} distinct group keys are required.`
      );
    }

    const scope = {tenantId: workspace.tenantId, workspaceId: workspace.workspaceId, groupKeys};
    const selected = selectGroupResultsDeletion(scope, await repository.getOriginalGroupResultInventory(
      workspace.tenantId, workspace.workspaceId
    ));
    const legacyGroupKey = groupKeys[0];
    const deletion = await repository.deleteGroupResultsAggregate({
      ...scope, expected: selected,
      ...(input.authority ? {authority: input.authority} : {}),
      buildActivity: result => buildWorkspaceActivity({
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "group_results_deleted",
        subjectType: "workspace",
        subjectId: workspace.workspaceId,
        summary: input.legacySingleGroupActivity
          ? `Deleted ${result.deletedTestRunCount} test run(s) for group '${legacyGroupKey}'.`
          : `Deleted ${result.deletedTestRunCount} test run(s) for ${groupKeys.length} selected group(s).`,
        details: {
          ...(input.legacySingleGroupActivity ? {groupKey: legacyGroupKey} : {groupKeys}),
          deletedTestRunCount: result.deletedTestRunCount,
          deletedResponseCount: result.deletedResponseCount,
          deletedReviewCount: result.deletedReviewCount,
          deletedTestLogCount: result.deletedTestLogCount,
          deletedAttachmentFileCount: result.deletedAttachmentFileCount,
          affectedParticipantSessionIds: result.affectedParticipantSessionIds,
          deletedTestRunIds: result.deletedTestRunIds
        }
      })
    });
    if (!deletion) {
      throw new FirstSliceError(409, "group_result_delete_conflict", "The selected workspace is no longer available.");
    }
    return {
      tenantKey: input.tenantKey,
      workspaceKey: input.workspaceKey,
      groupKeys,
      deletedTestRunCount: deletion.deletedTestRunCount,
      deletedResponseCount: deletion.deletedResponseCount,
      deletedReviewCount: deletion.deletedReviewCount,
      deletedTestLogCount: deletion.deletedTestLogCount,
      affectedParticipantSessionIds: deletion.affectedParticipantSessionIds,
      deletedTestRunIds: deletion.deletedTestRunIds
    };
  };

  return {
    async importSystemCheckReport(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const originalFileName = String(input.fileName ?? "").trim();
      if (
        !originalFileName ||
        originalFileName.length > 255 ||
        /[/\\]/.test(originalFileName) ||
        !/\.json$/i.test(originalFileName)
      ) {
        throw new FirstSliceError(
          400,
          "system_check_report_file_name_invalid",
          "A plain JSON report filename with at most 255 characters is required."
        );
      }
      if (
        !input.report ||
        typeof input.report !== "object" ||
        Array.isArray(input.report)
      ) {
        throw new FirstSliceError(
          400,
          "system_check_report_invalid",
          "The imported system-check report must be a JSON object."
        );
      }
      const source = input.report as Record<string, unknown>;
      const checkId = String(source.checkId ?? "").trim();
      if (!checkId || checkId.length > 200) {
        throw new FirstSliceError(
          400,
          "system_check_report_invalid",
          "The imported system-check report must contain a valid checkId."
        );
      }
      const systemCheck = await requireWorkspaceSystemCheck({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        checkId
      });
      const importedAt = now();
      const requestedModifiedAt = String(input.modifiedAt ?? "").trim();
      const fileModifiedAt = requestedModifiedAt
        ? parseLegacySystemCheckDate(requestedModifiedAt)
        : importedAt;
      if (!fileModifiedAt) {
        throw new FirstSliceError(
          400,
          "system_check_report_modified_at_invalid",
          "The system-check report file modification timestamp is invalid."
        );
      }
      const sourceDate = String(source.date ?? "").trim();
      if (sourceDate.length > 100) {
        throw new FirstSliceError(
          400,
          "system_check_report_invalid",
          "The imported system-check report date is too long."
        );
      }
      const createdAt =
        (sourceDate ? parseLegacySystemCheckDate(sourceDate) : null) ??
        fileModifiedAt;
      const sourceCheckLabel = String(source.checkLabel ?? "").trim();
      const sourceTitle = String(source.title ?? "").trim();
      if (sourceCheckLabel.length > 500 || sourceTitle.length > 500) {
        throw new FirstSliceError(
          400,
          "system_check_report_invalid",
          "The imported system-check report label or title is too long."
        );
      }
      const section = (current: string, deprecated: string): unknown =>
        source[current] !== undefined
          ? source[current]
          : source[deprecated] ?? [];
      const report: SystemCheckReport = {
        systemCheckReportId: idGenerator(),
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        sourcePackageId: systemCheck.sourcePackageId,
        originalFileName,
        fileModifiedAt,
        sourceDate: sourceDate || formatLegacySystemCheckDate(createdAt),
        checkId,
        checkLabel: sourceCheckLabel || systemCheck.displayLabel,
        title:
          sourceTitle ||
          sourceCheckLabel ||
          systemCheck.displayLabel,
        responses: source.responses ?? "",
        environment: normalizeSystemCheckReportEntries(
          "environment",
          section("environment", "envData")
        ),
        network: normalizeSystemCheckReportEntries(
          "network",
          section("network", "netData")
        ),
        questionnaire: normalizeSystemCheckReportEntries(
          "questionnaire",
          section("questionnaire", "questData")
        ),
        unit: normalizeSystemCheckReportEntries(
          "unit",
          section("unit", "unitData")
        ),
        createdAt
      };
      // Keep the first import's display time without making the server clock
      // part of the document's identity.
      const importIdentityDate = sourceDate || (requestedModifiedAt ? fileModifiedAt : null);
      const content = systemCheckReportMigrationContent(report, importIdentityDate);
      report.sourceDigest = createHash("sha256").update(JSON.stringify(content)).digest("hex");
      const nativeImportDocument = captureOriginalSystemCheckImport(source);
      const fileNameKey = originalFileName.toUpperCase();
      const event = buildWorkspaceActivity({
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "system_check_report_saved",
        subjectType: "system_check_report",
        subjectId: report.systemCheckReportId,
        summary: `Imported legacy system-check report '${originalFileName}' for '${report.checkId}'.`,
        details: {
          report,
          nativeImportDocument,
          importFormat: "original_testcenter_json",
          importIdentityDate,
          importedAt
        }
      });
      const existingReport = await repository.saveSystemCheckReportImport(event, events => {
        let latest: SystemCheckReport | undefined;
        for (const {details} of events) {
          if (details.importFormat !== "original_testcenter_json" ||
            !details.report || typeof details.report !== "object" || Array.isArray(details.report)) {
            continue;
          }
          const candidate = normalizeStoredSystemCheckReport(details.report as SystemCheckReport);
          if (candidate.originalFileName?.toUpperCase() !== fileNameKey) continue;
          const previousDocument = details.nativeImportDocument as OriginalSystemCheckImportDocument | undefined;
          const previousIdentityDate = details.importIdentityDate === null || typeof details.importIdentityDate === "string"
            ? details.importIdentityDate
            : legacySystemCheckImportIdentityDate(candidate, previousDocument, details.importedAt, sourceDate);
          if (!isDeepStrictEqual(systemCheckReportMigrationContent(candidate, previousIdentityDate), content)) continue;
          if (previousDocument && !isDeepStrictEqual(
            {...previousDocument, keyPhrase: ""},
            {...nativeImportDocument, keyPhrase: ""}
          )) continue;
          if (!latest || candidate.createdAt > latest.createdAt) latest = candidate;
        }
        return latest;
      });
      if (existingReport) return { report: existingReport, disposition: "already_imported" };
      return { report, disposition: "imported" };
    },
    async deleteGroupResults(input) {
      const groupKey = normalizeGroupKey(input.groupKey);
      const deletion = await deleteWorkspaceGroupResults({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        groupKeys: [groupKey],
        legacySingleGroupActivity: true
      });

      return {
        tenantKey: deletion.tenantKey,
        workspaceKey: deletion.workspaceKey,
        groupKey,
        deletedTestRunCount: deletion.deletedTestRunCount,
        deletedResponseCount: deletion.deletedResponseCount,
        deletedReviewCount: deletion.deletedReviewCount,
        deletedTestLogCount: deletion.deletedTestLogCount,
        affectedParticipantSessionIds: deletion.affectedParticipantSessionIds,
        deletedTestRunIds: deletion.deletedTestRunIds
      };
    },
    async deleteGroupResultsBulk(input) {
      if (input.confirmation !== input.workspaceKey) {
        throw new FirstSliceError(
          400,
          "group_result_delete_confirmation_mismatch",
          "The workspace key confirmation does not match."
        );
      }
      if (!Array.isArray(input.groupKeys) || input.groupKeys.length === 0) {
        throw new FirstSliceError(
          400,
          "group_result_group_keys_required",
          "At least one group key is required."
        );
      }
      return deleteWorkspaceGroupResults({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        groupKeys: input.groupKeys,
        ...(input.authority ? {authority: input.authority} : {})
      });
    },
    async deleteOriginalSystemCheckReports({authority,checkIds,...scope}) {
      const result: OriginalWorkspaceFileDeletionReport = {
        deleted: [], did_not_exist: [], not_allowed: [], was_used: [], incorrect_path: [], error: []
      };
      const records = checkIds.length ? await readSystemCheckReportRecords({...scope,originalCheckIds:checkIds}) : [];
      const deletable = records.filter(record => {
        if (!record.report.originalFileName?.includes('..')) return true;
        result.not_allowed.push(originalSystemCheckReportIdentity(record).id);
        return false;
      });
      const removed=new Set(await repository.deleteOriginalSystemCheckReportEvents({
        authority,activityEventIds:deletable.map(record=>record.activityEventId)
      }));
      for(const record of deletable){
        const status=removed.has(record.activityEventId)?'deleted':'did_not_exist';
        result[status].push(originalSystemCheckReportIdentity(record).id);
      }
      return result;
    },
    async deleteSystemCheckReports(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      if (input.confirmation !== input.workspaceKey) {
        throw new FirstSliceError(
          400,
          "system_check_report_delete_confirmation_mismatch",
          "The workspace key confirmation does not match."
        );
      }
      if (!Array.isArray(input.checkIds) || input.checkIds.length === 0) {
        throw new FirstSliceError(
          400,
          "system_check_report_check_ids_required",
          "At least one system-check ID is required."
        );
      }
      const checkIds = Array.from(
        new Set(input.checkIds.map(checkId => String(checkId).trim()).filter(Boolean))
      );
      if (checkIds.length === 0 || checkIds.length > 100) {
        throw new FirstSliceError(
          400,
          "system_check_report_check_ids_invalid",
          "Between 1 and 100 distinct system-check IDs are required."
        );
      }
      const normalizedCheckIds = new Set(checkIds.map(checkId => checkId.toUpperCase()));
      const records = (await readSystemCheckReportRecords({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey
      })).filter(record => normalizedCheckIds.has(record.report.checkId.toUpperCase()));
      const deletedReportIds = records.map(record => record.report.systemCheckReportId);
      const deletedCount = await repository.deleteWorkspaceActivityEventsByIds(
        records.map(record => record.activityEventId)
      );
      const deletedAt = now();
      await recordWorkspaceActivity({
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "system_check_reports_deleted",
        subjectType: "workspace",
        subjectId: workspace.workspaceId,
        summary: `Deleted ${deletedCount} system-check report(s) for ${checkIds.join(", ")}.`,
        details: { checkIds, deletedReportIds, deletedCount }
      });
      return { checkIds, deletedReportIds, deletedCount, deletedAt };
    }
  };
}
