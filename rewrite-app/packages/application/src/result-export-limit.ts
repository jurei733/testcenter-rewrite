import { FirstSliceError } from "./first-slice-error.js";

export const resultExportRowLimit = 50_000;

export const resultExportReadLimit = (completeSelection?: boolean): number =>
  resultExportRowLimit + (completeSelection ? 1 : 0);

export const assertCompleteResultExport = (rowCount: number, completeSelection?: boolean): void => {
  if (completeSelection && rowCount > resultExportRowLimit) {
    throw new FirstSliceError(
      413, "result_export_too_large",
      "The selected result export exceeds the 50,000-row limit. Select fewer groups."
    );
  }
};
