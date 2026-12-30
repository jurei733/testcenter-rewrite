import type { IncomingMessage, ServerResponse } from "node:http";
import { sendError } from "./responses.js";

export const readBearerToken = (request: IncomingMessage): string | null => {
  const authorization = request.headers.authorization;
  if (!authorization) {
    return null;
  }

  const [scheme, token] = authorization.trim().split(/\s+/);
  if (scheme?.toLowerCase() !== "bearer" || !token) {
    return null;
  }

  return token;
};

export const requireBearerToken = (
  request: IncomingMessage,
  response: ServerResponse
): string | null => {
  const token = readBearerToken(request);
  if (!token) {
    sendError(
      response,
      401,
      "admin_session_missing",
      "Admin bearer session is required."
    );
    return null;
  }

  return token;
};
