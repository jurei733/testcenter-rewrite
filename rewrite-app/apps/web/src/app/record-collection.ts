export type RecordCollectionRow = {
  label: string;
  value: string;
  href?: string;
};

export type RecordCollectionAction = {
  label: string;
  payload: Record<string, string>;
};

export type RecordCollectionDensity = "full" | "medium" | "small";

export type RecordCollectionProgressStep = {
  key: string;
  label: string;
  detail?: string;
  compactLabel: string;
  current?: boolean;
  complete?: boolean;
  marked?: boolean;
  selected?: boolean;
  actionLabel?: string;
  actionPayload?: Record<string, string>;
};

export type RecordCollectionProgressPreview = Record<string, string> | null;

export type RecordCollectionItem = {
  headline: string;
  subline: string;
  badges: string[];
  rows: RecordCollectionRow[];
  presentationState?: string;
  surfaceBackground?: string;
  speciesHighlighted?: boolean;
  progressLabel?: string;
  progressSteps?: RecordCollectionProgressStep[];
  selected?: boolean;
  actionLabel?: string;
  actionPayload?: Record<string, string>;
  actions?: RecordCollectionAction[];
};
