import { type ApiRuntime } from "../api-runtime.js";
import { handleMonitorControlHttp } from "./monitor-control.js";
import { handleMonitorEventsHttp } from "./monitor-events.js";
import { handleOpenRunsHttp } from "./open-runs.js";
import { handleParticipantAcknowledgementHttp } from "./participant-acknowledgement.js";
import { handleParticipantCommandsHttp } from "./participant-commands.js";
import { handleParticipantCompletionHttp } from "./participant-completion.js";
import { handleParticipantEntryHttp } from "./participant-entry.js";
import { handleParticipantEventsHttp } from "./participant-events.js";
import { handleParticipantProgressHttp } from "./participant-progress.js";
import { handleParticipantResourcesHttp } from "./participant-resources.js";
import { handleParticipantReviewsHttp } from "./participant-reviews.js";
import { handleParticipantSessionsHttp } from "./participant-sessions.js";
import { handleParticipantStateHttp } from "./participant-state.js";
import { readJsonBody } from "./request-body.js";
import { type HttpRequest } from "./request.js";
import { currentRunStatePattern, monitorOpenRunsPattern } from "./route-patterns.js";
import { type FirstSliceServices } from "@testcenter-rewrite-app/application";

export async function handleParticipantRoutes(
  http: HttpRequest & { services: FirstSliceServices }, runtime: ApiRuntime,
  readRequestJsonBody: <T>() => Promise<T>, readOptionalRequestJsonBody: <T>() => Promise<T | null>,
  readParticipantProgressRequestJsonBody: <T>() => Promise<T>, requestUserAgent: string | null
): Promise<boolean> {
  const { pathname } = http;
  const { systemCheckMedia } = runtime.config;
  if (await handleParticipantEntryHttp({ ...http, runtime, readRequestJsonBody })) return true;

  if (await handleParticipantCommandsHttp({ ...http, readRequestJsonBody })) return true;
  const currentRunStateMatch = currentRunStatePattern.exec(pathname);

  if (await handleParticipantAcknowledgementHttp({ ...http, readRequestJsonBody })) return true;

  if (await handleParticipantEventsHttp({ ...http, runtime })) return true;

  if (await handleParticipantStateHttp({ ...http, runtime, currentRunStateMatch, readJsonBody })) return true;

  if (await handleParticipantResourcesHttp({ ...http, systemCheckMedia })) return true;

  if (await handleParticipantSessionsHttp({ ...http, runtime, readRequestJsonBody, readOptionalRequestJsonBody })) return true;

  if (await handleParticipantProgressHttp({ ...http, readRequestJsonBody, readParticipantProgressRequestJsonBody })) return true;

  if (await handleParticipantReviewsHttp({ ...http, readRequestJsonBody, requestUserAgent })) return true;

  if (await handleParticipantCompletionHttp({ ...http, readRequestJsonBody, readOptionalRequestJsonBody })) return true;

  const monitorOpenRunsMatch = monitorOpenRunsPattern.exec(pathname);

  if (await handleMonitorEventsHttp({ ...http, runtime })) return true;

  if (await handleOpenRunsHttp({ ...http, monitorOpenRunsMatch })) return true;

  if (await handleMonitorControlHttp({ ...http, runtime, readRequestJsonBody })) return true;
  return false;
}
