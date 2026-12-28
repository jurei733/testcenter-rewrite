import type { IncomingMessage, ServerResponse } from "node:http";
import type { URL } from "node:url";
import type { ProofOfWorkManager } from "../proof-of-work.js";
import type { createRequestLifecycle } from "../request-lifecycle.js";

export type HttpRequest = {
  request: IncomingMessage;
  response: ServerResponse;
  url: URL;
  pathname: string;
};

export type LoginProtection = {
  proofOfWork: Pick<ProofOfWorkManager, "verify">;
};

export type StreamLifecycle = {
  requestLifecycle: ReturnType<typeof createRequestLifecycle>;
};

export type WorkspaceFileProfile = {
  config: { originalUiVersion: string | undefined };
};
