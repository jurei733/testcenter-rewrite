import type {
  GetContentReleaseActivationReadinessResponse,
  GetContentReleaseResponse,
  GetImportJobResponse,
  GetSourcePackageResponse
} from "@testcenter-rewrite-app/contracts";
import { parseJsonDocument } from "./rewrite-app-shell.readers";
import type { RecordCollectionItem } from "./record-collection";
import type { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";

export function contentActionItems(content: RewriteAppUiStateService["content"]): RecordCollectionItem[] {
  const sourcePackageDetail = parseJsonDocument<GetSourcePackageResponse>(
    content.sourcePackageDetailView
  )?.sourcePackageDetail;
  const importJobDetail = parseJsonDocument<GetImportJobResponse>(
    content.importJobDetailView
  )?.importJobDetail;
  const readiness = parseJsonDocument<GetContentReleaseActivationReadinessResponse>(
    content.contentReleaseActivationReadinessView
  )?.activationReadiness;
  const releaseDetail = parseJsonDocument<GetContentReleaseResponse>(
    content.contentReleaseDetailView
  )?.contentReleaseDetail;
  const items: RecordCollectionItem[] = [];
  const selectedSourcePackageId = content.sourcePackageId.trim();
  const selectedImportJobId = content.importJobId.trim();
  const selectedReleaseId = content.contentReleaseId.trim();

  if (!selectedSourcePackageId) {
    items.push({
      headline: "Create source package",
      subline: content.sourceFileName.trim() || "untitled source",
      badges: ["intake", content.sourceMediaType.trim() || "media type missing"],
      rows: [
        {
          label: "Document",
          value: content.sourceDocument.trim()
            ? `${content.sourceDocument.trim().length} chars ready`
            : "source document missing"
        },
        {
          label: "Expected Result",
          value: "Persist an uploaded package and select it"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { contentCommand: "createSourcePackage" }
    });
  } else if (!sourcePackageDetail) {
    items.push({
      headline: "Load selected package detail",
      subline: selectedSourcePackageId,
      badges: ["detail read"],
      rows: [
        {
          label: "Selected Package",
          value: selectedSourcePackageId
        },
        {
          label: "Expected Result",
          value: "Show structure, import history, and release history"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { contentCommand: "loadSourcePackageDetail" }
    });
  }

  if (sourcePackageDetail) {
    const latestImportJob = sourcePackageDetail.importJobs[0];
    const hasCompletedImport = sourcePackageDetail.importJobs.some(
      importJob => importJob.status === "completed"
    );
    if (
      sourcePackageDetail.sourcePackage.status === "rejected" ||
      latestImportJob?.status === "failed"
    ) {
      items.push({
        headline: "Retry failed package import",
        subline: sourcePackageDetail.sourcePackage.fileName,
        badges: [sourcePackageDetail.sourcePackage.status, "retry"],
        rows: [
          {
            label: "Latest Import",
            value: latestImportJob?.status ?? "none"
          },
          {
            label: "Expected Result",
            value: "Create a new import attempt with the current source document"
          }
        ],
        actionLabel: "Apply Suggestion",
        actionPayload: { contentCommand: "retrySourcePackageImport" }
      });
    } else if (!hasCompletedImport) {
      items.push({
        headline: "Create import job",
        subline: sourcePackageDetail.sourcePackage.fileName,
        badges: [sourcePackageDetail.sourcePackage.status, "import"],
        rows: [
          {
            label: "Attempts",
            value: String(sourcePackageDetail.importJobs.length)
          },
          {
            label: "Expected Result",
            value: "Produce a staged content release or diagnostics"
          }
        ],
        actionLabel: "Apply Suggestion",
        actionPayload: { contentCommand: "createImportJob" }
      });
    }
  }

  if (selectedImportJobId && !importJobDetail) {
    items.push({
      headline: "Load selected import detail",
      subline: selectedImportJobId,
      badges: ["detail read"],
      rows: [
        {
          label: "Selected Import",
          value: selectedImportJobId
        },
        {
          label: "Expected Result",
          value: "Show diagnostics and linked package or release"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { contentCommand: "loadImportJobDetail" }
    });
  }

  if (importJobDetail?.importJob.status === "failed") {
    items.push({
      headline: "Retry this failed import",
      subline: importJobDetail.importJob.importJobId,
      badges: ["failed", `${importJobDetail.importJob.diagnostics.length} diagnostic(s)`],
      rows: [
        {
          label: "Source Package",
          value: importJobDetail.sourcePackage?.sourcePackageId ?? selectedSourcePackageId
        },
        {
          label: "Expected Result",
          value: "Run another import attempt for the same package"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { contentCommand: "retrySourcePackageImport" }
    });
  }

  if (selectedReleaseId && !readiness) {
    items.push({
      headline: "Check release readiness",
      subline: selectedReleaseId,
      badges: ["activation guard"],
      rows: [
        {
          label: "Selected Release",
          value: selectedReleaseId
        },
        {
          label: "Expected Result",
          value: "Resolve whether activation is clear or blocked"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { contentCommand: "loadReleaseReadiness" }
    });
  }

  if (readiness) {
    const firstBlockingRun = readiness.blockingOpenRuns[0];
    if (readiness.canActivate && readiness.contentRelease.status === "staged") {
      items.push({
        headline: "Activate selected release",
        subline: readiness.contentRelease.releaseLabel,
        badges: ["staged", "clear"],
        rows: [
          {
            label: "Current Active",
            value: readiness.activeContentReleaseId ?? "none"
          },
          {
            label: "Expected Result",
            value: "Promote this release and supersede the previous active release"
          }
        ],
        actionLabel: "Apply Suggestion",
        actionPayload: { contentCommand: "activateContentRelease" }
      });
    } else if (!readiness.canActivate && firstBlockingRun) {
      items.push({
        headline: "Open blocking run in Runtime",
        subline: firstBlockingRun.testRunId,
        badges: ["blocked", firstBlockingRun.status],
        rows: [
          {
            label: "Participant",
            value: firstBlockingRun.loginKey
          },
          {
            label: "Expected Result",
            value: "Jump to the run that blocks activation"
          }
        ],
        actionLabel: "Apply Suggestion",
        actionPayload: {
          contentCommand: "openBlockingRunInRuntime",
          loginKey: firstBlockingRun.loginKey,
          groupKey: firstBlockingRun.groupKey,
          bookletKey: firstBlockingRun.bookletKey,
          participantSessionId: firstBlockingRun.participantSessionId,
          testRunId: firstBlockingRun.testRunId,
          currentUnitKey: firstBlockingRun.currentUnitKey ?? ""
        }
      });
    }
  }

  if (selectedReleaseId && !releaseDetail) {
    items.push({
      headline: "Load selected release detail",
      subline: selectedReleaseId,
      badges: ["release detail"],
      rows: [
        {
          label: "Selected Release",
          value: selectedReleaseId
        },
        {
          label: "Expected Result",
          value: "Show lineage, runtime snapshot, sessions, and runs"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { contentCommand: "loadContentReleaseDetail" }
    });
  }

  if (items.length === 0) {
    items.push({
      headline: "Refresh content reads",
      subline: content.contentReleaseId.trim() || "workspace content state",
      badges: ["read model"],
      rows: [
        {
          label: "Package",
          value: selectedSourcePackageId || "none selected"
        },
        {
          label: "Expected Result",
          value: "Reload package, import, release, session, and activity lists"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { contentCommand: "refreshContentReads" }
    });
  }

  return items;
}
