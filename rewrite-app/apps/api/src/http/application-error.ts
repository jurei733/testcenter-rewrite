import { FirstSliceError } from "@testcenter-rewrite-app/application";

export const isFirstSliceError = (value: unknown): value is FirstSliceError =>
  value instanceof Error &&
  "statusCode" in value &&
  "errorCode" in value;
