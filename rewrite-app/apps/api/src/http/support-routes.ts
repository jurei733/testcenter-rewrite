import { type BugReportSubmissionWindow, type ApiRuntime } from "../api-runtime.js";
import { type HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import {
  BUG_REPORT_MAX_REPORT_LENGTH,
  BUG_REPORT_MAX_TAG_LENGTH,
  BUG_REPORT_MAX_TITLE_LENGTH,
  type BugReportConfigResponse,
  type CreateProofOfWorkChallengeRequest,
  type CreateProofOfWorkChallengeResponse,
  type SubmitBugReportRequest,
  type SubmitBugReportResponse,
  productionApiRoutes,
  redactBugReportText
} from "@testcenter-rewrite-app/contracts";

const BUG_REPORT_SUBMISSION_WINDOW_MS = 10 * 60 * 1_000;
const BUG_REPORT_MAX_SUBMISSIONS_PER_WINDOW = 3;
const BUG_REPORT_MAX_CLIENT_WINDOWS = 10_000;
const BUG_REPORT_GITHUB_TIMEOUT_MS = 10_000;
const validateBugReportRequest = (
  body: unknown
): SubmitBugReportRequest | null => {
  if (!body || typeof body !== "object") {
    return null;
  }
  const candidate = body as Partial<SubmitBugReportRequest>;
  const title = typeof candidate.title === "string" ? candidate.title.trim() : "";
  const tag = typeof candidate.tag === "string" ? candidate.tag.trim() : "";
  const report =
    typeof candidate.report === "string" ? candidate.report.trim() : "";
  if (
    !title ||
    title.length > BUG_REPORT_MAX_TITLE_LENGTH ||
    /[\r\n]/.test(title) ||
    !tag ||
    tag.length > BUG_REPORT_MAX_TAG_LENGTH ||
    !/^[\p{L}\p{N} ._-]+$/u.test(tag) ||
    !report ||
    report.length > BUG_REPORT_MAX_REPORT_LENGTH
  ) {
    return null;
  }
  return { title, tag, report };
};

const consumeBugReportSubmission = (
  windows: Map<string, BugReportSubmissionWindow>,
  clientKey: string,
  now = Date.now()
): number | null => {
  const current = windows.get(clientKey);
  if (!current || now - current.startedAt >= BUG_REPORT_SUBMISSION_WINDOW_MS) {
    if (!current && windows.size >= BUG_REPORT_MAX_CLIENT_WINDOWS) {
      for (const [key, window] of windows) {
        if (now - window.startedAt >= BUG_REPORT_SUBMISSION_WINDOW_MS) {
          windows.delete(key);
        }
      }
      if (windows.size >= BUG_REPORT_MAX_CLIENT_WINDOWS) {
        return Math.ceil(BUG_REPORT_SUBMISSION_WINDOW_MS / 1_000);
      }
    }
    windows.set(clientKey, { startedAt: now, count: 1 });
    return null;
  }
  if (current.count >= BUG_REPORT_MAX_SUBMISSIONS_PER_WINDOW) {
    return Math.max(
      1,
      Math.ceil((current.startedAt + BUG_REPORT_SUBMISSION_WINDOW_MS - now) / 1_000)
    );
  }
  current.count += 1;
  return null;
};

const publishBugReport = async (input: {
  repository: string;
  token: string;
  request: SubmitBugReportRequest;
}): Promise<string> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), BUG_REPORT_GITHUB_TIMEOUT_MS);
  try {
    const githubResponse = await fetch(
      `https://api.github.com/repos/${input.repository}/issues`,
      {
        method: "POST",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${input.token}`,
          "Content-Type": "application/json",
          "User-Agent": "testcenter-rewrite",
          "X-GitHub-Api-Version": "2022-11-28"
        },
        body: JSON.stringify({
          title: redactBugReportText(input.request.title),
          body: redactBugReportText(input.request.report),
          labels: ["Testcenter", redactBugReportText(input.request.tag)]
        }),
        signal: controller.signal
      }
    );
    // Cancel a stalled body even after fetch has resolved with the headers.
    const responseBody = githubResponse.body?.pipeThrough(new TransformStream(), {
      signal: controller.signal
    });
    const payload = await new Response(responseBody).json() as { html_url?: unknown } | null;
    const issueUrl = payload?.html_url;
    if (
      !githubResponse.ok ||
      typeof issueUrl !== "string" ||
      !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/[1-9]\d*$/.test(issueUrl)
    ) {
      throw new Error(`GitHub issue creation failed with HTTP ${githubResponse.status}.`);
    }
    return issueUrl;
  } finally {
    clearTimeout(timeout);
  }
};

export async function handleSupportRoutes(
  { request, response, pathname }: HttpRequest, runtime: ApiRuntime,
  readRequestJsonBody: <T>() => Promise<T>
): Promise<boolean> {
  if (
    request.method === "POST" &&
    pathname === productionApiRoutes.system.createProofOfWorkChallenge
  ) {
    const body =
      await readRequestJsonBody<CreateProofOfWorkChallengeRequest>();
    const challenge = runtime.proofOfWork.createChallenge(body);
    response.setHeader("cache-control", "no-store");
    sendJson<CreateProofOfWorkChallengeResponse>(response, 200, challenge);
    return true;
  }

  if (
    request.method === "GET" &&
    pathname === productionApiRoutes.system.getBugReportConfig
  ) {
    response.setHeader("cache-control", "no-store");
    sendJson<BugReportConfigResponse>(response, 200, {
      enabled: runtime.bugReport.enabled,
      target: runtime.bugReport.enabled
        ? runtime.bugReport.repository
        : null
    });
    return true;
  }

  if (
    request.method === "POST" &&
    pathname === productionApiRoutes.system.submitBugReport
  ) {
    const repository = runtime.bugReport.repository;
    const token = runtime.bugReport.token;
    if (!runtime.bugReport.enabled || !repository || !token) {
      sendError(
        response,
        503,
        "bug_report_not_configured",
        "Direct bug-report submission is not configured. Download the report instead."
      );
      return true;
    }
    const bugReportRequest = validateBugReportRequest(
      await readRequestJsonBody<unknown>()
    );
    if (!bugReportRequest) {
      sendError(
        response,
        400,
        "invalid_bug_report",
        "Bug report title, tag, or report content is invalid."
      );
      return true;
    }
    const retryAfterSeconds = consumeBugReportSubmission(
      runtime.bugReport.submissionWindows,
      request.socket.remoteAddress ?? "unknown"
    );
    if (retryAfterSeconds !== null) {
      response.setHeader("retry-after", String(retryAfterSeconds));
      sendError(
        response,
        429,
        "bug_report_rate_limited",
        "Too many bug reports were submitted from this client. Try again later.",
        { retryAfterSeconds }
      );
      return true;
    }
    try {
      const issueUrl = await publishBugReport({
        repository,
        token,
        request: bugReportRequest
      });
      sendJson<SubmitBugReportResponse>(response, 201, {
        success: true,
        message: "Bericht gesendet, vielen Dank!",
        issueUrl
      });
    } catch {
      sendError(
        response,
        502,
        "bug_report_delivery_failed",
        "The bug report could not be delivered. Download it and contact support."
      );
    }
    return true;
  }
  return false;
}
