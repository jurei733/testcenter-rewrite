import type {
  MonitorRunCommandResult,
  MonitorRunCommandType,
  OpenMonitorRun,
  TestRun
} from "@testcenter-rewrite-app/domain";

export type MonitorReadPort = {
  listOpenRuns(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    bookletSpecies?: string;
    participantSessionId?: string;
    testRunId?: string;
    unitKey?: string;
    status?: TestRun["status"];
    limit?: number | null;
  }): Promise<OpenMonitorRun[]>;
  exportOpenRunsCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    bookletSpecies?: string;
    participantSessionId?: string;
    testRunId?: string;
    unitKey?: string;
    status?: TestRun["status"];
    limit?: number;
  }): Promise<string>;
};

export type MonitorControlPort = {
  issueRunCommand(input: {
    tenantKey: string;
    workspaceKey: string;
    testRunId: string;
    commandType: MonitorRunCommandType;
    debugArguments?: string[];
    actorId?: string | null;
    targetUnitKey?: string | null;
    remainingSeconds?: number | null;
  }): Promise<MonitorRunCommandResult>;
  issueRunCommands(input: {
    tenantKey: string;
    workspaceKey: string;
    testRunIds: string[];
    commandType: MonitorRunCommandType;
    debugArguments?: string[];
    actorId?: string | null;
    targetUnitKey?: string | null;
    remainingSeconds?: number | null;
  }): Promise<{
    commands: MonitorRunCommandResult[];
    failures: Array<{
      testRunId: string;
      statusCode: number;
      error: string;
      message: string;
      details: unknown;
    }>;
  }>;
};
