export type AppView =
  | "home"
  | "workspace"
  | "content"
  | "runtime"
  | "participant"
  | "system-check"
  | "ops";

export type SummaryCard = {
  label: string;
  headline: string;
  detail: string;
};

export type ActivityFeedItem = {
  title: string;
  detail: string;
};

export type { PersistedShellState } from "./rewrite-app-shell.persistence-fields";

export const SHELL_STORAGE_KEY = "testcenter-rewrite-app-shell";
export const DEFAULT_SOURCE_DOCUMENT =
  '<assessment><booklet key="booklet:starter" label="Starter"><unit key="unit-1" label="Entry" /><unit key="unit-participant-route" label="Participant Route" /><unit key="unit-paused" label="Paused Work" /></booklet></assessment>';

export const createInitialSummaryCards = (): SummaryCard[] => [
  {
    label: "Workspace",
    headline: "Idle",
    detail: "Run setup or refresh the workspace overview to build the first summary snapshot."
  },
  {
    label: "Content",
    headline: "Waiting",
    detail: "Create and import a source package to surface activation and diagnostics state here."
  },
  {
    label: "Runtime",
    headline: "No Session",
    detail: "Sign in a participant to see current runtime status, current unit, and available actions."
  },
  {
    label: "Monitor",
    headline: "No Signal",
    detail: "Open the monitor view to track whether active runs are blocking a new release activation."
  }
];
