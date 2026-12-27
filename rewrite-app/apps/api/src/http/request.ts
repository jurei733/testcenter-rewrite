import type { IncomingMessage, ServerResponse } from "node:http";
import type { URL } from "node:url";

export type HttpRequest = {
  request: IncomingMessage;
  response: ServerResponse;
  url: URL;
  pathname: string;
};
