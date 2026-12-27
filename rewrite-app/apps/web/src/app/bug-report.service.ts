import { Injectable, inject, signal } from "@angular/core";

import { productionApiRoutes } from "@testcenter-rewrite-app/contracts/api-routes";
import {
  buildBugReportText,
  type BugReportConfigResponse,
  type SubmitBugReportResponse
} from "@testcenter-rewrite-app/contracts/bug-report";

import { RewriteAppApiService } from "./rewrite-app-api.service";
import { copyBugReportText, downloadBugReportText } from "./bug-report-file";
import { frontendBuildReference } from "./frontend-build-reference";

type BugReportStatus =
  | { kind: "idle"; message: "" }
  | { kind: "working" | "success" | "error"; message: string };

@Injectable({ providedIn: "root" })
export class BugReportService {
  readonly isOpen = signal(false);
  readonly reportText = signal("");
  readonly config = signal<BugReportConfigResponse>({
    enabled: false,
    target: null
  });
  readonly status = signal<BugReportStatus>({ kind: "idle", message: "" });
  readonly delivery = signal<"ready" | "sending" | "sent">("ready");
  readonly issueUrl = signal<string | null>(null);

  private readonly api = inject(RewriteAppApiService);
  private readonly previousErrors: string[] = [];

  constructor() {
    void this.loadConfig();
  }

  async loadConfig(): Promise<void> {
    try {
      const { payload } = await this.api.send<BugReportConfigResponse>(
        "GET",
        productionApiRoutes.system.getBugReportConfig
      );
      this.config.set(payload);
    } catch {
      this.config.set({ enabled: false, target: null });
    }
  }

  capture(error: unknown, buildRef?: string | null): void {
    const normalized = this.normalizeError(error);
    this.openReport({
      label: normalized.label,
      message: normalized.message,
      stack: normalized.stack,
      buildRef
    });
  }

  openForMessage(message: string, buildRef?: string | null): void {
    this.openReport({
      label: "ApplicationError",
      message,
      stack: null,
      buildRef
    });
  }

  close(): void {
    this.isOpen.set(false);
  }

  clearForNavigation(): void {
    this.close();
    this.reportText.set("");
    this.previousErrors.length = 0;
  }

  async copy(): Promise<void> {
    const report = this.reportText();
    try {
      await copyBugReportText(report);
      this.setLocalStatus(report, { kind: "success", message: "Fehlerbericht kopiert." });
    } catch {
      this.setLocalStatus(report, {
        kind: "error",
        message: "Der Fehlerbericht konnte nicht kopiert werden. Bitte herunterladen."
      });
    }
  }

  download(): void {
    const report = this.reportText();
    downloadBugReportText(report);
    this.setLocalStatus(report, {
      kind: "success",
      message: "Fehlerbericht heruntergeladen."
    });
  }

  private setLocalStatus(report: string, status: BugReportStatus): void {
    if (report === this.reportText() && this.delivery() !== "sending") {
      this.status.set(status);
    }
  }

  async submit(report: string): Promise<void> {
    if (!this.isOpen() || !this.config().enabled || this.delivery() !== "ready" ||
        report !== this.reportText()) {
      return;
    }
    this.delivery.set("sending");
    this.status.set({ kind: "working", message: "Fehlerbericht wird gesendet …" });
    try {
      const { payload } = await this.api.send<SubmitBugReportResponse>(
        "POST",
        productionApiRoutes.system.submitBugReport,
        {
          title: `Testcenter runtime error ${this.readErrorId()}`,
          tag: "Runtime Error",
          report
        }
      );
      if (report !== this.reportText()) {
        return;
      }
      this.issueUrl.set(payload.issueUrl);
      this.status.set({ kind: "success", message: payload.message });
      this.delivery.set("sent");
    } catch (error) {
      if (report !== this.reportText()) {
        return;
      }
      this.status.set({
        kind: "error",
        message: this.api.isApiError(error)
          ? error.message
          : "Der Fehlerbericht konnte nicht gesendet werden. Bitte herunterladen."
      });
      this.delivery.set("ready");
    }
  }

  private openReport(input: {
    label: string;
    message: string;
    stack: string | null;
    buildRef?: string | null;
  }): void {
    const errorId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}`;
    this.reportText.set(
      buildBugReportText({
        errorId,
        label: input.label,
        message: input.message,
        timestamp: new Date().toISOString(),
        url: globalThis.location?.href ?? "unknown",
        userAgent: globalThis.navigator?.userAgent ?? "unknown",
        buildRef: input.buildRef ?? frontendBuildReference(),
        stack: input.stack,
        previousErrors: this.previousErrors
      })
    );
    this.previousErrors.push(`${input.label}: ${input.message}`);
    if (this.previousErrors.length > 5) {
      this.previousErrors.shift();
    }
    this.issueUrl.set(null);
    this.status.set({ kind: "idle", message: "" });
    this.delivery.set("ready");
    this.isOpen.set(true);
  }

  private readErrorId(): string {
    return /^Error ID: (.+)$/m.exec(this.reportText())?.[1] ?? "unknown";
  }

  private normalizeError(error: unknown): {
    label: string;
    message: string;
    stack: string | null;
  } {
    if (error instanceof Error) {
      return {
        label: error.name || "Error",
        message: error.message || String(error),
        stack: error.stack ?? null
      };
    }
    let message: string;
    try {
      message = typeof error === "string"
        ? error
        : JSON.stringify(error) || String(error);
    } catch {
      message = String(error);
    }
    return {
      label: "UnhandledError",
      message,
      stack: null
    };
  }
}
