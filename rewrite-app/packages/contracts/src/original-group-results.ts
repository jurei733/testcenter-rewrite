/** Original AdminDAO::getResultStats wire shape; lastChange is Unix seconds. */
export type OriginalGroupResult = {
  groupName: string;
  groupLabel: string;
  bookletsStarted: number;
  numUnitsMin: number;
  numUnitsMax: number;
  numUnitsTotal: number;
  numUnitsAvg: number;
  lastChange: number;
};

export type WorkspaceResultGroupsView = {
  includesCanonical: boolean;
  items: OriginalGroupResult[];
};

/** The JSON selection limit complements the server's request body size limit. */
export const MAX_SELECTED_RESULT_GROUPS = 5_000;
export const MAX_DELETED_RESULT_GROUPS = 100;
