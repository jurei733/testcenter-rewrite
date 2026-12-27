export const productionApiRoutes = {
  admin: {
    bootstrap: "/api/v1/admin/auth/bootstrap",
    signIn: "/api/v1/admin/auth/sign-in",
    signOut: "/api/v1/admin/auth/sign-out",
    changeOwnPassword: "/api/v1/admin/auth/password",
    currentSession: "/api/v1/admin/auth/current-session",
    listSessions: "/api/v1/admin/auth/sessions",
    revokeSessions: "/api/v1/admin/auth/sessions:revoke",
    revokeSession: "/api/v1/admin/auth/sessions/:adminSessionId",
    exportSessionsCsv: "/api/v1/admin/auth/sessions.csv",
    listUsers: "/api/v1/admin/users",
    createUser: "/api/v1/admin/users",
    updateUser: "/api/v1/admin/users/:adminUserId",
    deleteUser: "/api/v1/admin/users/:adminUserId",
    resetPassword: "/api/v1/admin/users/:adminUserId/password",
    assignRole: "/api/v1/admin/users/:adminUserId/role-assignments",
    revokeRole:
      "/api/v1/admin/users/:adminUserId/role-assignments/:roleAssignmentId",
    exportUsersCsv: "/api/v1/admin/users.csv",
    listAuditEvents: "/api/v1/admin/audit-events",
    exportAuditEventsCsv: "/api/v1/admin/audit-events.csv",
    updateApplicationSettings: "/api/v1/admin/application-settings",
    patchOriginalApplicationSettings: "/api/v1/admin/original-interface/application-settings",
    applicationAssets: "/api/v1/admin/application-assets"
  },
  platform: {
    listTenants: "/api/v1/platform/tenants",
    exportTenantsCsv: "/api/v1/platform/tenants.csv",
    createTenant: "/api/v1/platform/tenants"
  },
  workspace: {
    createWorkspace: "/api/v1/tenants/:tenantKey/workspaces",
    listWorkspaces: "/api/v1/tenants/:tenantKey/workspaces",
    exportWorkspacesCsv: "/api/v1/tenants/:tenantKey/workspaces.csv",
    getWorkspaceOverview: "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey",
    updateWorkspace: "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey",
    deleteWorkspace: "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey",
    exportWorkspaceOverviewCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/workspace-overview.csv",
    getStudyMonitorSummary:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/study-monitor/summary",
    getStudyMonitorParticipantMatrix:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/study-monitor/participants",
    getStudyMonitorParticipant:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/study-monitor/participants/:loginKey",
    getStudyMonitorGroup:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/study-monitor/groups/:groupKey",
    getStudyMonitorBooklet:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/study-monitor/booklets/:bookletKey",
    getStudyMonitorUnit:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/study-monitor/units/:unitKey",
    getStudyMonitorRun:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/study-monitor/runs/:testRunId",
    listWorkspaceActivityEvents:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/activity-events",
    listAttachments:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/attachments",
    downloadAttachmentPagesPdf:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/attachments/pages.pdf",
    getAttachment:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/attachments/:attachmentId",
    downloadAttachmentPagePdf:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/attachments/:attachmentId/page.pdf",
    uploadAttachmentFile:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/attachments/:attachmentId/files",
    getAttachmentFile:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/attachments/:attachmentId/files/:attachmentFileId",
    deleteAttachmentFile:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/attachments/:attachmentId/files/:attachmentFileId",
    createSourcePackage: "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/source-packages",
    assembleSourcePackages:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/source-package-assemblies",
    listSourcePackages: "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/source-packages",
    getWorkspaceFileCatalog: "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/files",
    uploadWorkspaceFile: "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/files",
    downloadWorkspaceFile: "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/files/:sourcePackageId/download",
    replaceWorkspaceFile: "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/files/:sourcePackageId/replacements",
    getSourcePackage:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/source-packages/:sourcePackageId",
    downloadSourcePackage:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/source-packages/:sourcePackageId/download",
    getSourcePackageDeletionReadiness:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/source-packages/:sourcePackageId/deletion-readiness",
    deleteSourcePackage:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/source-packages/:sourcePackageId",
    deleteSourcePackages:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/source-package-deletions",
    replaceSourcePackage:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/source-packages/:sourcePackageId/replacements",
    exportSourcePackagesCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/source-packages.csv",
    retrySourcePackageImport:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/source-packages/:sourcePackageId/retry-import",
    createImportJob: "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/import-jobs",
    listImportJobs: "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/import-jobs",
    getImportJob:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/import-jobs/:importJobId",
    exportImportJobsCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/import-jobs.csv",
    listParticipantSessions:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/participant-sessions",
    getParticipantSession:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/participant-sessions/:participantSessionId",
    exportParticipantSessionsCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/participant-sessions.csv",
    importParticipantRoster:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/participant-roster",
    listParticipantRoster:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/participant-roster",
    exportParticipantRosterCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/participant-roster.csv",
    exportStudyMonitorCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/study-monitor.csv",
    exportStudyMonitorParticipantMatrixCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/study-monitor-participants.csv",
    exportStudyMonitorRunCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/study-monitor-runs/:testRunId.csv",
    exportOpenRunsCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/open-runs.csv",
    exportResponseCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/responses.csv",
    exportOriginalResultArchive:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/original-results.zip",
    exportLogCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/logs.csv",
    exportActivityCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/activity-events.csv",
    listParticipantTestLogs:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/test-logs",
    exportReviewCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/reviews.csv",
    listDetailedResponses:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/responses/detailed",
    listGroupResults:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/results/groups",
    deleteOriginalTestSessions:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/results/original-tests",
    listOriginalTestSessions:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/results/original-tests",
    listOriginalGroupResults:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/results/original-groups",
    deleteOriginalGroupResults:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/results/original-groups",
    listReviews:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/reviews",
    createReview:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/reviews",
    updateReview:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/reviews/:reviewId",
    deleteReview:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/reviews/:reviewId",
    deleteGroupResults:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/results/groups/:groupKey",
    deleteGroupResultsBulk:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/results/groups",
    listContentReleases:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/content-releases",
    exportContentReleasesCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/content-releases.csv",
    listSystemChecks:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/system-checks",
    getSystemCheck:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/system-checks/:checkId",
    saveSystemCheckReport:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/system-checks/:checkId/reports",
    listSystemCheckReports:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/system-check-reports",
    getSystemCheckReportStatistics:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/system-check-reports/statistics",
    deleteSystemCheckReports:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/system-check-reports",
    importSystemCheckReport:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/system-check-reports/import",
    exportSystemCheckReportsCsv:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/system-check-reports.csv",
    exportSystemCheckReports:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/system-check-reports",
    exportSystemCheckReportsJson:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/system-check-reports.json",
    getContentRelease:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/content-releases/:contentReleaseId",
    getContentReleaseActivationReadiness:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/content-releases/:contentReleaseId/activation-readiness",
    activateContentRelease:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/content-releases/:contentReleaseId/activate"
  },
  participant: {
    signIn: "/api/v1/participant/auth/sign-in",
    signOut: "/api/v1/participant/sessions/:participantSessionId/access",
    launch: "/api/v1/participant/starter:launch",
    getRuntimeState: "/api/v1/participant/sessions/:participantSessionId/runtime-state",
    getCurrentRunState:
      "/api/v1/participant/sessions/:participantSessionId/current-state",
    eventStream:
      "/api/v1/participant/sessions/:participantSessionId/events",
    acknowledgeEventStream:
      "/api/v1/participant/sessions/:participantSessionId/events/acknowledgements",
    listPendingCommands:
      "/api/v1/participant/sessions/:participantSessionId/commands",
    acknowledgeCommand:
      "/api/v1/participant/sessions/:participantSessionId/commands/:commandId/acknowledgement",
    getResource:
      "/api/v1/participant/sessions/:participantSessionId/resources/:resourcePath",
    saveProgress: "/api/v1/participant/test-runs/:testRunId/save-progress",
    saveTestLogs: "/api/v1/participant/test-runs/:testRunId/test-logs",
    selectAdaptiveState:
      "/api/v1/participant/test-runs/:testRunId/adaptive-states/:stateKey",
    listReviews: "/api/v1/participant/test-runs/:testRunId/reviews",
    exportReviewsCsv:
      "/api/v1/participant/sessions/:participantSessionId/exports/reviews.csv",
    exportReviews:
      "/api/v1/participant/sessions/:participantSessionId/exports/reviews",
    createReview: "/api/v1/participant/test-runs/:testRunId/reviews",
    updateReview:
      "/api/v1/participant/test-runs/:testRunId/reviews/:reviewId",
    deleteReview:
      "/api/v1/participant/test-runs/:testRunId/reviews/:reviewId",
    unlockTestlet:
      "/api/v1/participant/test-runs/:testRunId/testlets/:testletKey/unlock",
    resumeSession: "/api/v1/participant/sessions/:participantSessionId/resume",
    resumeRun: "/api/v1/participant/test-runs/:testRunId/resume",
    returnToStarter:
      "/api/v1/participant/test-runs/:testRunId/return-to-starter",
    completeRun: "/api/v1/participant/test-runs/:testRunId/complete"
  },
  monitor: {
    openRuns: "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/monitor/open-runs",
    eventStream:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/monitor/events",
    issueRunCommands:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/monitor/open-runs/commands",
    issueRunCommand:
      "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/monitor/open-runs/:testRunId/commands"
  },
  system: {
    getTime: "/api/v1/system/time",
    createProofOfWorkChallenge: "/api/v1/system/proof-of-work/challenges",
    getBugReportConfig: "/api/v1/system/bug-report",
    submitBugReport: "/api/v1/system/bug-reports",
    getApplicationSettings: "/api/v1/system/application-settings",
    getApplicationAsset: "/api/v1/system/application-assets",
    getRuntimeDiagnostics: "/diagnostics/runtime",
    getRuntimeConfig: "/diagnostics/config",
    getSystemCheckAccess: "/api/v1/system-check/access",
    listSystemCheckChoices: "/api/v1/system-check/choices",
    downloadSpeedTestPackage: "/speed-test/random-package/:size",
    uploadSpeedTestPackage: "/speed-test/random-package"
  }
} as const;
