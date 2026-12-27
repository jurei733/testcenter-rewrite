import type {
  ParticipantCommandCompletionRequest,
  ParticipantCommandCompletionResult,
  ParticipantControllerContext,
  ParticipantControllerTimerInterruptionRequest,
  ParticipantControllerTimerInterruptionResult,
  ParticipantNativeCommandRequest,
  ParticipantNativeCommandResult
} from "@testcenter-rewrite-app/contracts/participant-native-command";
import type {
  PrepareParticipantStarterExitRequest,
  PrepareParticipantStarterExitResponse
} from "@testcenter-rewrite-app/contracts/participant-starter-exit";
import type {
  ContentReleaseRuntimeSnapshot,
  ParticipantCurrentRunState,
  ParticipantDebugSnapshot,
  ParticipantRunCommand,
  ParticipantRunCommandApplicationResult,
  ParticipantRuntimeState,
  ParticipantSession,
  ParticipantTestLogEntryInput,
  TestRun,
  WorkspaceReview
} from "@testcenter-rewrite-app/domain";

export type ParticipantRuntimePort = {
  interruptControllerTimer(input: ParticipantControllerTimerInterruptionRequest & { participantSessionId: string }): Promise<ParticipantControllerTimerInterruptionResult>;
  getControllerContext(input: { participantSessionId: string; testRunId?: string }): Promise<ParticipantControllerContext>;
  listPendingCommands(input: { participantSessionId: string; testRunId: string }): Promise<ParticipantRunCommand[]>;
  acknowledgeCommand(input: { participantSessionId: string; testRunId: string; commandId: string }): Promise<ParticipantRunCommand>;
  executeCommand(input: { participantSessionId: string; testRunId: string; commandId: string; controllerStatus?: string; controllerDispatch?: ParticipantNativeCommandRequest["controllerDispatch"]; terminationNoop?: true; commandCompletion?: "browser-v1" }): Promise<ParticipantRunCommandApplicationResult>;
  executeNativeCommand(input: ParticipantNativeCommandRequest & { participantSessionId: string }): Promise<ParticipantNativeCommandResult>;
  completeCommand(input: ParticipantCommandCompletionRequest & { participantSessionId: string }): Promise<ParticipantCommandCompletionResult>;
  updateConnection(input: {
    participantSessionId: string; testRunId: string;
    action: "open" | "acknowledge" | "close" | "poll"; connectionId?: string;
  }): Promise<boolean>;
  expireConnections(): Promise<void>;
  signIn(input: {
    tenantKey?: string | null;
    workspaceKey?: string;
    loginKey: string;
    groupKey?: string;
    password?: string;
    participantCode?: string;
  }): Promise<ParticipantSession>;
  getRuntimeState(input: {
    participantSessionId: string;
  }): Promise<ParticipantRuntimeState>;
  getCurrentRunState(input: {
    participantSessionId: string;
    testRunId?: string;
    includeBookletAssets?: boolean;
  }): Promise<ParticipantCurrentRunState>;
  getDebugState(input: {
    participantSessionId: string;
    testRunId: string;
    unitResponses?: Record<string, string>;
    conditionXml?: string;
  }): Promise<ParticipantDebugSnapshot>;
  getResource(input: {
    participantSessionId: string;
    resourcePath: string;
  }): Promise<NonNullable<ContentReleaseRuntimeSnapshot["resourceEntries"]>[number]>;
  launch(input: { participantSessionId: string; bookletKey?: string; controllerLifecycle?: "browser-v1" }): Promise<TestRun>;
  resumeSession(input: {
    participantSessionId: string;
    bookletKey?: string;
    controllerLifecycle?: "browser-v1";
  }): Promise<TestRun>;
  saveProgress(input: {
    testRunId: string;
    deliveryId?: string;
    responseOnly?: boolean;
    responseTimestamp?: number;
    currentUnitKey?: string | null;
    responseUnitKey?: string | null;
    transientUnitResponses?: Record<string, string>;
    status: Extract<TestRun["status"], "running" | "paused">;
    unitResponse?: string | null;
    confirmTestletTimeLeave?: boolean;
    confirmTestletLeaveLock?: boolean;
    logs?: Array<{
      unitKey?: string | null;
      originalUnitId?: string | null;
      entries: ParticipantTestLogEntryInput[];
    }>;
  }): Promise<TestRun>;
  saveTestLogs(input: {
    testRunId: string;
    deliveryId?: string;
    logs: Array<{
      unitKey?: string | null;
      originalUnitId?: string | null;
      entries: ParticipantTestLogEntryInput[];
    }>;
  }): Promise<number>;
  selectAdaptiveState(input: {
    testRunId: string;
    stateKey: string;
    optionKey: string;
  }): Promise<TestRun>;
  listReviews(input: { testRunId: string }): Promise<WorkspaceReview[]>;
  exportReviewsCsv(input: {
    participantSessionId: string;
  }): Promise<string | null>;
  exportReviews(input: {
    participantSessionId: string;
    format: "csv" | "json";
  }): Promise<string | null>;
  createReview(input: {
    testRunId: string;
    unitKey?: string | null;
    page?: number | null;
    pageLabel?: string | null;
    reviewerId?: string;
    category?: string;
    categories?: string[];
    priority?: number;
    comment: string;
    userAgent?: string | null;
  }): Promise<WorkspaceReview>;
  updateReview(input: {
    testRunId: string;
    reviewId: string;
    unitKey?: string | null;
    page?: number | null;
    pageLabel?: string | null;
    reviewerId?: string;
    category?: string;
    categories?: string[];
    priority?: number;
    comment?: string;
  }): Promise<WorkspaceReview>;
  deleteReview(input: {
    testRunId: string;
    reviewId: string;
  }): Promise<string>;
  unlockTestlet(input: {
    testRunId: string;
    testletKey: string;
    code: string;
  }): Promise<TestRun>;
  resumeRun(input: { testRunId: string }): Promise<TestRun>;
  prepareStarterExit(input: PrepareParticipantStarterExitRequest & {
    testRunId: string;
  }): Promise<PrepareParticipantStarterExitResponse>;
  returnToStarter(input: {
    testRunId: string;
    currentUnitKey?: string | null;
    expectedStatus?: TestRun["status"];
    responseUnitKey?: string | null;
    unitResponse?: string | null;
    transientUnitResponses?: Record<string, string>;
    confirmTestletTimeLeave?: boolean;
    confirmTestletLeaveLock?: boolean;
  }): Promise<TestRun>;
  completeRun(input: {
    testRunId: string;
    responseTimestamp?: number;
    responseUnitKey?: string | null;
    unitResponse?: string | null;
    transientUnitResponses?: Record<string, string>;
    confirmTestletTimeLeave?: boolean;
    confirmTestletLeaveLock?: boolean;
  }): Promise<TestRun>;
};
