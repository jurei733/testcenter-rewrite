import type {
  MonitorOpenRunsResponse,
  ParticipantCurrentRunStateResponse,
  ParticipantRuntimeStateResponse
} from "@testcenter-rewrite-app/contracts";
import type { RecordCollectionItem } from "./record-collection";
import { parseJsonDocument } from "./rewrite-app-shell.readers";
import type { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";

export function runtimeActionItems(runtime: RewriteAppUiStateService["runtime"]): RecordCollectionItem[] {
  const runtimeState = parseJsonDocument<ParticipantRuntimeStateResponse>(
    runtime.runtimeStateView
  )?.runtimeState;
  const currentRunState = parseJsonDocument<ParticipantCurrentRunStateResponse>(
    runtime.currentRunStateView
  )?.currentRunState;
  const openRuns = parseJsonDocument<MonitorOpenRunsResponse>(
    runtime.openRunsView
  )?.items ?? [];
  const items: RecordCollectionItem[] = [];
  const preparedLoginKey = runtime.loginKey.trim();
  const preparedGroupKey = runtime.groupKey.trim();
  const preparedBookletKey = runtime.bookletKey.trim();

  if (
    preparedLoginKey &&
    !runtime.participantSessionId.trim() &&
    !runtimeState &&
    !currentRunState
  ) {
    items.push({
      headline: "Start prepared participant",
      subline: preparedLoginKey,
      badges: [
        preparedGroupKey || "default group",
        preparedBookletKey || "default booklet"
      ],
      rows: [
        {
          label: "Login",
          value: preparedLoginKey
        },
        {
          label: "Group",
          value: preparedGroupKey || `group:${preparedLoginKey}`
        },
        {
          label: "Booklet",
          value: preparedBookletKey || "active release default"
        },
        {
          label: "Expected Result",
          value: "Create a participant session and start the first run"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { runtimeCommand: "participantLaunch" }
    });
  }

  if (runtimeState && runtimeState.availableAction !== "none") {
    const headline =
      runtimeState.availableAction === "launch"
        ? "Start first run for this session"
        : "Resume the participant session";
    items.push({
      headline,
      subline: runtimeState.participantSession.loginKey,
      badges: [runtimeState.runtimeStatus, runtimeState.availableAction],
      rows: [
        {
          label: "Session",
          value: runtimeState.participantSession.participantSessionId
        },
        {
          label: "Latest Run",
          value: runtimeState.latestTestRun?.testRunId ?? "none yet"
        },
        {
          label: "Expected Result",
          value:
            runtimeState.availableAction === "launch"
              ? "Create a running test run"
              : "Return the latest run to running"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { runtimeCommand: "resumeSession" }
    });
  }

  if (currentRunState) {
    const currentUnitLabel =
      currentRunState.currentUnit.displayLabel ??
      currentRunState.currentUnit.unitKey ??
      "none";
    if (currentRunState.availableActions.includes("resume")) {
      items.push({
        headline: "Resume paused run",
        subline: currentRunState.testRun.testRunId,
        badges: [currentRunState.testRun.status, "resume"],
        rows: [
          {
            label: "Current Unit",
            value: currentUnitLabel
          },
          {
            label: "Booklet",
            value: currentRunState.booklet.displayLabel
          },
          {
            label: "Expected Result",
            value: "Run status becomes running"
          }
        ],
        actionLabel: "Apply Suggestion",
        actionPayload: { runtimeCommand: "resumeRun" }
      });
    }

    if (currentRunState.testRun.status === "paused") {
      items.push({
        headline: "Monitor resume selected run",
        subline: currentRunState.testRun.testRunId,
        badges: [currentRunState.testRun.status, "monitor", "resume"],
        rows: [
          {
            label: "Current Unit",
            value: currentUnitLabel
          },
          {
            label: "Booklet",
            value: currentRunState.booklet.displayLabel
          },
          {
            label: "Expected Result",
            value: "Operator command records activity and returns the run to running"
          }
        ],
        actionLabel: "Apply Suggestion",
        actionPayload: { runtimeCommand: "monitorResume" }
      });
    }

    if (currentRunState.availableActions.includes("save_progress")) {
      const isPaused = currentRunState.testRun.status === "paused";
      items.push({
        headline: isPaused ? "Save current unit as running" : "Pause at current unit",
        subline: currentRunState.currentUnit.unitKey ?? currentUnitLabel,
        badges: [currentRunState.testRun.status, "save_progress"],
        rows: [
          {
            label: "Run",
            value: currentRunState.testRun.testRunId
          },
          {
            label: "Current Unit",
            value: currentUnitLabel
          },
          {
            label: "Expected Result",
            value: isPaused ? "Run status becomes running" : "Run status becomes paused"
          }
        ],
        actionLabel: "Apply Suggestion",
        actionPayload: {
          runtimeCommand: isPaused ? "saveRunning" : "savePaused"
        }
      });
    }

    if (currentRunState.testRun.status === "running") {
      items.push({
        headline: "Monitor pause selected run",
        subline: currentRunState.testRun.testRunId,
        badges: [currentRunState.testRun.status, "monitor", "pause"],
        rows: [
          {
            label: "Current Unit",
            value: currentUnitLabel
          },
          {
            label: "Booklet",
            value: currentRunState.booklet.displayLabel
          },
          {
            label: "Expected Result",
            value: "Operator command records activity and moves the run to paused"
          }
        ],
        actionLabel: "Apply Suggestion",
        actionPayload: { runtimeCommand: "monitorPause" }
      });
    }

    if (currentRunState.availableActions.includes("complete")) {
      items.push({
        headline: "Complete current run",
        subline: currentRunState.testRun.testRunId,
        badges: [currentRunState.testRun.status, "complete"],
        rows: [
          {
            label: "Session",
            value: currentRunState.participantSession.participantSessionId
          },
          {
            label: "Current Unit",
            value: currentUnitLabel
          },
          {
            label: "Expected Result",
            value: "Close the participant session and clear activation blockers"
          }
        ],
        actionLabel: "Apply Suggestion",
        actionPayload: { runtimeCommand: "completeRun" }
      });
    }

    if (["paused", "running"].includes(currentRunState.testRun.status)) {
      items.push({
        headline: "Monitor complete selected run",
        subline: currentRunState.testRun.testRunId,
        badges: [currentRunState.testRun.status, "monitor", "complete"],
        rows: [
          {
            label: "Session",
            value: currentRunState.participantSession.participantSessionId
          },
          {
            label: "Current Unit",
            value: currentUnitLabel
          },
          {
            label: "Expected Result",
            value: "Operator command closes the session and clears the monitor blocker"
          }
        ],
        actionLabel: "Apply Suggestion",
        actionPayload: { runtimeCommand: "monitorComplete" }
      });
    }
  }

  if (openRuns.length > 0) {
    items.push({
      headline: "Review activation blockers",
      subline: `${openRuns.length} open run${openRuns.length === 1 ? "" : "s"}`,
      badges: ["monitor", "activation guard"],
      rows: [
        {
          label: "Newest Run",
          value: openRuns[0]?.testRunId ?? "unknown"
        },
        {
          label: "Session",
          value: openRuns[0]?.participantSessionId ?? "unknown"
        },
        {
          label: "Participant",
          value:
            openRuns[0]?.participantRosterEntry?.displayName ??
            openRuns[0]?.loginKey ??
            "unknown"
        },
        {
          label: "Expected Result",
          value: "Refresh monitor and current runtime context"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { runtimeCommand: "refreshRuntimeReads" }
    });
  }

  if (items.length === 0) {
    items.push({
      headline: "Refresh runtime context",
      subline: runtime.participantSessionId.trim() || "no session selected",
      badges: ["read model"],
      rows: [
        {
          label: "Session",
          value: runtime.participantSessionId.trim() || "select or sign in first"
        },
        {
          label: "Run",
          value: runtime.testRunId.trim() || "none selected"
        },
        {
          label: "Expected Result",
          value: "Reload session, current run, and monitor state"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { runtimeCommand: "refreshRuntimeReads" }
    });
  }

  return items;
}
