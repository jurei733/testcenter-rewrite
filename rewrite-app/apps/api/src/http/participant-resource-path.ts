import type { IncomingMessage } from "node:http";

export const participantResourcePathByRequest = new WeakMap<IncomingMessage, string>();
