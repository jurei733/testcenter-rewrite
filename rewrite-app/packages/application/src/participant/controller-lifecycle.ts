import { FirstSliceError } from "../first-slice-error.js";

export const usesBrowserControllerLifecycle = (value: unknown): boolean => {
  if (value !== undefined && value !== "browser-v1") {
    throw new FirstSliceError(400, "participant_controller_lifecycle_invalid", "Unsupported controller lifecycle.");
  }
  return value === "browser-v1";
};
