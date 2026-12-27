import type { WorkspaceAdminReadPort } from "./ports/workspace-read-contracts.js";
import {
  formatOriginalSystemCheckReports,
  summarizeOriginalSystemCheckReports
} from "./original-system-check-report-wire.js";
import type { SystemCheckReports } from "./system-check-reports.js";

export type WorkspaceSystemCheckReadDependencies = {
  systemCheckReports: SystemCheckReports;
};

type WorkspaceSystemCheckRead = Pick<WorkspaceAdminReadPort,
  | "listSystemCheckReports"
  | "exportSystemCheckReportsCsv"
  | "exportSystemCheckReportsJson"
  | "exportOriginalSystemCheckReports"
  | "listOriginalSystemCheckReportOverview"
  | "getSystemCheckReportStatistics"
>;

export function createWorkspaceSystemCheckRead(dependencies: WorkspaceSystemCheckReadDependencies): WorkspaceSystemCheckRead {
  const { systemCheckReports } = dependencies;
  const {
    readSystemCheckReports,
    exportSystemCheckReportsCsv,
    exportSystemCheckReportsJson,
    readSystemCheckReportRecords,
    legacySystemCheckFileData,
    buildSystemCheckReportStatistics
  } = systemCheckReports;

  return {
    async listSystemCheckReports(input) {
      return readSystemCheckReports(input);
    },
    async exportSystemCheckReportsCsv(input) {
      return exportSystemCheckReportsCsv(input);
    },
    async exportSystemCheckReportsJson(input) {
      return exportSystemCheckReportsJson(input);
    },
    async exportOriginalSystemCheckReports({checkIds,format,...scope}) {
      const records = await readSystemCheckReportRecords({
        ...scope, originalCheckIds: checkIds
      });
      return formatOriginalSystemCheckReports(records, format, legacySystemCheckFileData);
    },
    async listOriginalSystemCheckReportOverview(scope) {
      const records = await readSystemCheckReportRecords({
        ...scope, originalCheckIds: null
      });
      return summarizeOriginalSystemCheckReports(records);
    },
    async getSystemCheckReportStatistics(input) {
      return buildSystemCheckReportStatistics(input);
    }
  };
}
