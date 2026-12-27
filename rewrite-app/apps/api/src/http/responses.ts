import type { ServerResponse } from "node:http";

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8"
};

export const securityHeaders = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "SAMEORIGIN",
  "permissions-policy": "camera=(self), geolocation=(), microphone=()"
};

export const sendJson = <T>(
  response: ServerResponse,
  statusCode: number,
  body: T
): void => {
  response.writeHead(statusCode, {
    ...securityHeaders,
    ...jsonHeaders
  });
  endResponse(response, JSON.stringify(body, null, 2));
};

export const headResponses = new WeakSet<ServerResponse>();

export const endResponse = (response: ServerResponse, body?: string | Buffer): void => {
  if (headResponses.has(response)) {
    response.end();
    return;
  }

  response.end(body);
};
