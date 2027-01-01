import { endResponse, securityHeaders } from "./responses.js";
import { encodeOriginalReportJson } from "@testcenter-rewrite-app/application";
import { type ServerResponse } from "node:http";

export const sendOriginalJson = (response: ServerResponse, body: unknown, statusCode = 200): void => {
  const json = encodeOriginalReportJson(body);
  response.writeHead(statusCode, { ...securityHeaders, "content-type": "application/json" });
  endResponse(response, json);
};
