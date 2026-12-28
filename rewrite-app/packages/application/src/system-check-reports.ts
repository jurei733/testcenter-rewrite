import type {
  SystemCheckReport,
  SystemCheckReportEntry,
  SystemCheckReportStatistics
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import { localDateTimeToIso, readTimeZoneParts } from "./local-time.js";
import { formatOriginalReportCsv } from "./original-report-csv.js";
import {
  originalSystemCheckDigest,
  originalSystemCheckReportFields,
  originalSystemCheckReportIdentity
} from "./original-system-check-report-wire.js";
import type {
  OriginalSystemCheckImportDocument,
  OriginalSystemCheckSections
} from "./original-system-check-report-wire.js";
import type { ResultExportOptions } from "./result-export-options.js";
import { requireWorkspace } from "./workspace-scope.js";

type SystemCheckReportsDependencies = {
  repository: Pick<FirstSliceRepository,
    "getTenantByKey" | "getWorkspaceByScope" | "listWorkspaceActivityEventsByWorkspace"
  >;
  participantAccessTimeZone: string;
};

export function createSystemCheckReports(dependencies: SystemCheckReportsDependencies) {
  const { repository, participantAccessTimeZone } = dependencies;

  const normalizeSystemCheckReportEntries = (
    section: string,
    entries: unknown
  ): SystemCheckReportEntry[] => {
    if (!Array.isArray(entries) || entries.length > 200) {
      throw new FirstSliceError(
        400,
        "system_check_report_invalid",
        `System-check report section '${section}' must contain at most 200 entries.`
      );
    }
    return entries.map((candidate, index) => {
      if (
        !candidate ||
        typeof candidate !== "object" ||
        Array.isArray(candidate)
      ) {
        throw new FirstSliceError(
          400,
          "system_check_report_invalid",
          `System-check report section '${section}' contains an invalid entry at index ${index}.`
        );
      }
      const entry = candidate as Record<string, unknown>;
      const label = String(entry.label ?? "").trim();
      if (!label) {
        throw new FirstSliceError(
          400,
          "system_check_report_invalid",
          `System-check report section '${section}' contains an invalid entry at index ${index}.`
        );
      }
      const value = entry.value;
      if (
        value !== null &&
        typeof value !== "string" &&
        typeof value !== "number" &&
        typeof value !== "boolean"
      ) {
        throw new FirstSliceError(
          400,
          "system_check_report_invalid",
          `System-check report value '${label}' must be scalar.`
        );
      }
      return {
        id: String(entry.id ?? index).trim() || String(index),
        type: String(entry.type ?? section).trim() || section,
        label,
        value,
        warning: Boolean(entry.warning)
      };
    });
  };

  const formatLegacySystemCheckDate = (timestamp: string): string => {
    const timestampMs = Date.parse(timestamp);
    if (!Number.isFinite(timestampMs)) {
      return timestamp;
    }
    const [year, month, day, hour, minute, second] = readTimeZoneParts(
      timestampMs,
      participantAccessTimeZone
    );
    const pad = (value: number): string => String(value).padStart(2, "0");
    return `${year}-${pad(month)}-${pad(day)} ${pad(hour)}:${pad(minute)}:${pad(second)}`;
  };

  const parseLegacySystemCheckDate = (value: string): string | null => {
    const normalized = value.trim();
    const localMatch =
      /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(
        normalized
      );
    if (localMatch) {
      return localDateTimeToIso(
        [
          Number(localMatch[1]),
          Number(localMatch[2]),
          Number(localMatch[3]),
          Number(localMatch[4]),
          Number(localMatch[5]),
          Number(localMatch[6])
        ],
        participantAccessTimeZone
      );
    }
    const timestampMs = Date.parse(normalized);
    return Number.isFinite(timestampMs) ? new Date(timestampMs).toISOString() : null;
  };

  const normalizeStoredSystemCheckReport = (
    report: SystemCheckReport
  ): SystemCheckReport => {
    const createdAt =
      String(report.createdAt ?? "").trim() || "1970-01-01T00:00:00.000Z";
    const systemCheckReportId = String(report.systemCheckReportId ?? "").trim();
    return {
      ...report,
      sourceDate:
        String(report.sourceDate ?? "").trim() ||
        formatLegacySystemCheckDate(createdAt),
      originalFileName:
        String(report.originalFileName ?? "").trim() ||
        `report_${systemCheckReportId || "unknown"}.json`,
      fileModifiedAt:
        String(report.fileModifiedAt ?? "").trim() || createdAt,
      createdAt
    };
  };

  const legacySystemCheckFileData = (
    report: SystemCheckReport
  ): Array<{ id: string; label: string; value: string }> => {
    const fileModifiedAt = report.fileModifiedAt ?? report.createdAt;
    const timestampMs = Date.parse(fileModifiedAt);
    return [
      {
        id: "date",
        label: "DatumTS",
        value: Number.isFinite(timestampMs)
          ? String(Math.floor(timestampMs / 1_000))
          : ""
      },
      {
        id: "datestr",
        label: "Datum",
        value: formatLegacySystemCheckDate(fileModifiedAt)
      },
      {
        id: "filename",
        label: "FileName",
        value:
          report.originalFileName ??
          `report_${report.systemCheckReportId}.json`
      }
    ];
  };

  const legacySystemCheckReportDocument = (report: SystemCheckReport) => ({
    date: report.sourceDate ?? formatLegacySystemCheckDate(report.createdAt),
    checkId: report.checkId,
    checkLabel: report.checkLabel,
    title: report.title,
    responses: report.responses,
    environment: report.environment,
    network: report.network,
    questionnaire: report.questionnaire,
    unit: report.unit,
    fileData: legacySystemCheckFileData(report)
  });

  const systemCheckReportMigrationContent = (
    report: SystemCheckReport,
    date: string | null
  ) => ({
    date,
    checkId: report.checkId.toUpperCase(),
    checkLabel: report.checkLabel,
    title: report.title,
    responses: report.responses,
    environment: report.environment,
    network: report.network,
    questionnaire: report.questionnaire,
    unit: report.unit
  });

  const legacySystemCheckImportIdentityDate = (
    report: SystemCheckReport,
    document: OriginalSystemCheckImportDocument | undefined,
    importedAt: unknown,
    requestedSourceDate: string
  ): string | null => {
    const date = report.sourceDate ?? "";
    const modifiedAt = report.fileModifiedAt ?? report.createdAt;
    if (
      document?.date?.trim() || report.createdAt !== modifiedAt ||
      (requestedSourceDate !== "" && date === requestedSourceDate) ||
      (!document && date !== formatLegacySystemCheckDate(modifiedAt))
    ) {
      return date;
    }
    // Older imports persisted the same instantaneous value in both fields
    // when the request supplied neither a report date nor a file timestamp.
    return modifiedAt === importedAt ? null : modifiedAt;
  };

  const readSystemCheckReportRecords = async (input: {
    tenantKey: string;
    workspaceKey: string;
    checkId?: string;
    checkIds?: string[];
    verifyCurrentAccess?: ResultExportOptions["verifyCurrentAccess"];
    limit?: number;
    originalCheckIds?: string[] | null;
  }): Promise<Array<{
    activityEventId: string;
    report: SystemCheckReport;
    nativeSections?: OriginalSystemCheckSections;
    nativeImportDocument?: OriginalSystemCheckImportDocument;
  }>> => {
    const workspace = await requireWorkspace(
      repository,
      input.tenantKey,
      input.workspaceKey
    );
    const limit = Math.max(1, Math.min(input.limit ?? 100, 500));
    if (input.checkIds !== undefined && (!Array.isArray(input.checkIds) ||
      input.checkIds.some(id => typeof id !== "string" || !id.trim()))) {
      throw new FirstSliceError(400, "system_check_report_check_ids_invalid",
        "System-check report filters must contain nonempty check IDs.");
    }
    // Source distinguishes no filter from an explicitly empty selection.
    const keys = [...(input.checkId?.trim() ? [input.checkId] : []), ...(input.checkIds ?? [])];
    const selectedCheckIds = input.checkIds === undefined && keys.length === 0 ? null
      : new Set(keys.map(key => key.trim().toUpperCase()));
    const native = input.originalCheckIds !== undefined;
    const originalCheckIds = input.originalCheckIds ? new Set(input.originalCheckIds) : null;
    const events = await repository.listWorkspaceActivityEventsByWorkspace(
      workspace.tenantId,
      workspace.workspaceId,
      ['system_check_report_saved']
    );
    const records = events
      .flatMap(event => {
        const stored = event.details.report;
        if (!stored || typeof stored !== "object" || Array.isArray(stored)) return [];
        const report = normalizeStoredSystemCheckReport(stored as SystemCheckReport);
        if (native && typeof (stored as SystemCheckReport).sourceDate === "string") {
          report.sourceDate = (stored as SystemCheckReport).sourceDate;
        }
        return [{
          activityEventId: event.activityEventId,
          dated: Boolean(String((stored as SystemCheckReport).createdAt ?? "").trim()),
          report,
          nativeSections: native ? event.details.nativeSections as OriginalSystemCheckSections | undefined : undefined,
          nativeImportDocument: event.details.nativeImportDocument as OriginalSystemCheckImportDocument | undefined
        }];
      })
      .filter(
        record =>
          native ? originalCheckIds === null || originalCheckIds.has(originalSystemCheckReportIdentity(record).id) :
            selectedCheckIds === null || selectedCheckIds.has(record.report.checkId.toUpperCase())
      )
      .sort((left, right) => {
        if (!native) return right.report.createdAt.localeCompare(left.report.createdAt);
        // IQB 19.2 reads its time-prefixed report files in ascending order.
        // Keep undated legacy rows last and break ties independently of storage order.
        if (left.dated !== right.dated) return left.dated ? -1 : 1;
        const byTime = left.report.createdAt.localeCompare(right.report.createdAt);
        if (byTime !== 0) return byTime;
        if (left.activityEventId === right.activityEventId) return 0;
        return left.activityEventId < right.activityEventId ? -1 : 1;
      });
    await input.verifyCurrentAccess?.({ tenantId: workspace.tenantId, workspaceId: workspace.workspaceId });
    return input.limit == null ? records : records.slice(0, limit);
  };

  const readSystemCheckReports = async (input: {
    tenantKey: string;
    workspaceKey: string;
    checkId?: string;
    checkIds?: string[];
    limit?: number;
  }): Promise<SystemCheckReport[]> => {
    const records = await readSystemCheckReportRecords({
      ...input,
      limit: input.limit ?? 100
    });
    return records.map(record => record.report);
  };

  const buildSystemCheckReportStatistics = async (input: {
    tenantKey: string;
    workspaceKey: string;
    checkId?: string;
    checkIds?: string[];
  }): Promise<SystemCheckReportStatistics[]> => {
    const records = await readSystemCheckReportRecords(input);
    const reports = records.map(record => record.report);
    const digests = new Map(records.map(({report,nativeImportDocument}) =>
      [report, originalSystemCheckDigest(report, nativeImportDocument)]));
    const breakdown = (values: string[], trim = true): Array<{ value: string; count: number }> => {
      const counts = new Map<string, number>();
      for (const rawValue of values) {
        const value = trim ? rawValue.trim() || "unknown" : rawValue;
        counts.set(value, (counts.get(value) ?? 0) + 1);
      }
      return Array.from(counts, ([value, count]) => ({ value, count })).sort(
        (left, right) => right.count - left.count || left.value.localeCompare(right.value)
      );
    };
    const entryValue = (
      report: SystemCheckReport,
      section: "environment" | "network",
      ids: string[],
      labels: string[]
    ): string => {
      const entry = report[section].find(
        candidate =>
          ids.includes(candidate.id.toLowerCase()) ||
          labels.includes(candidate.label.toLowerCase())
      );
      return String(entry?.value ?? "unknown");
    };
    // SysCheckReportFile::getDigest uses exact authored labels, not entry IDs.
    // Preserve its literal separator even when either field is absent; keep
    // the established name-only canonical distributions independently intact.
    const byCheckId = new Map<string, SystemCheckReport[]>();
    for (const report of reports) {
      const key = report.checkId.toUpperCase();
      byCheckId.set(key, [...(byCheckId.get(key) ?? []), report]);
    }
    return Array.from(byCheckId.values())
      .map(group => ({
        checkId: group[0].checkId,
        checkLabel: group[0].checkLabel,
        reportCount: group.length,
        latestReportAt: group[0].createdAt,
        operatingSystems: breakdown(
          group.map(report =>
            entryValue(report, "environment", ["os"], ["betriebssystem", "betriebsystem"])
          )
        ),
        browsers: breakdown(
          group.map(report => entryValue(report, "environment", ["browser"], ["browser"]))
        ),
        operatingSystemVersions: breakdown(group.map(report => digests.get(report)!.os), false),
        browserVersions: breakdown(group.map(report => digests.get(report)!.browser), false),
        overallRatings: breakdown(
          group.map(report =>
            entryValue(report, "network", ["nw-overall"], ["gesamtbewertung"])
          )
        )
      }))
      .sort((left, right) => left.checkId.localeCompare(right.checkId));
  };

  const exportSystemCheckReportsCsv = async (input: {
    tenantKey: string;
    workspaceKey: string;
    checkId?: string;
    checkIds?: string[];
    verifyCurrentAccess?: ResultExportOptions["verifyCurrentAccess"];
    limit?: number;
  }): Promise<string> => {
    const records = await readSystemCheckReportRecords(input);
    const baseHeaders = [
      "Titel",
      "SysCheck-Id",
      "SysCheck",
      "Responses",
      "DatumTS",
      "Datum",
      "FileName"
    ];
    const dynamicHeaders: string[] = [];
    const rows = records.map(record => {
      const {report} = record;
      const values = new Map<string, unknown>([
        ["Titel", report.title],
        ["SysCheck-Id", report.checkId],
        ["SysCheck", report.checkLabel],
        [
          "Responses",
          report.responses == null ||
          report.responses === "" ||
          report.responses === false ||
          report.responses === 0 ||
          (Array.isArray(report.responses) && report.responses.length === 0)
            ? ""
            : JSON.stringify(report.responses)
        ]
      ]);
      for (const entry of originalSystemCheckReportFields(record,legacySystemCheckFileData(report))) {
        values.set(entry.label, entry.value);
        if (!baseHeaders.includes(entry.label) && !dynamicHeaders.includes(entry.label)) {
          dynamicHeaders.push(entry.label);
        }
      }
      return values;
    });
    const headers = [...baseHeaders, ...dynamicHeaders];
    return formatOriginalReportCsv(headers, rows.map(row => Object.fromEntries(row)));
  };

  const exportSystemCheckReportsJson = async (input: {
    tenantKey: string;
    workspaceKey: string;
    checkId?: string;
    checkIds?: string[];
    limit?: number;
  }): Promise<string> => {
    const reports = (await readSystemCheckReportRecords(input)).map(record => record.report);
    return `${JSON.stringify(
      reports.map(legacySystemCheckReportDocument),
      null,
      2
    )}\n`;
  };

  return {
    normalizeSystemCheckReportEntries,
    formatLegacySystemCheckDate,
    parseLegacySystemCheckDate,
    normalizeStoredSystemCheckReport,
    legacySystemCheckFileData,
    systemCheckReportMigrationContent,
    legacySystemCheckImportIdentityDate,
    readSystemCheckReportRecords,
    readSystemCheckReports,
    buildSystemCheckReportStatistics,
    exportSystemCheckReportsCsv,
    exportSystemCheckReportsJson
  };
}

export type SystemCheckReports = ReturnType<typeof createSystemCheckReports>;
