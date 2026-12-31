import type { AttachmentFile, Workspace, WorkspaceAttachment } from "@testcenter-rewrite-app/domain";
import { requireActiveAdminSession } from "./admin-access.js";
import type { AdminSessionReader } from "./admin-access.js";
import { attachmentGroupKeys } from "./attachment-group-scope.js";
import { attachmentStorageId } from "./attachment-storage-id.js";
import { FirstSliceError } from "./first-slice-error.js";
import type { AttachmentPort } from "./ports/workspace-write-contracts.js";
import type { FirstSliceRepository, WorkspaceUnitReader } from "./ports/repository-contracts.js";
import type { AttachmentFileChange } from "./original-attachment-response.js";
import { createOriginalAttachmentPort } from "./original-attachment.js";
import type { OriginalAuthenticationPort } from "./original-authentication.js";
import type { WorkspaceActivity } from "./workspace-activity.js";
import { requireWorkspace } from "./workspace-scope.js";

type AttachmentServicesDependencies = {
  repository: AdminSessionReader & WorkspaceUnitReader & Pick<FirstSliceRepository,
    | "deleteAttachmentFile"
    | "getAttachmentFileById"
    | "getOriginalTestAdministrationInventory"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listAttachmentFilesByWorkspace"
    | "listContentReleasesByWorkspace"
    | "listOriginalPersonTestIdentities"
    | "listParticipantRosterEntriesByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listTenants"
    | "listTestRunsByWorkspace"
    | "mutateOriginalAttachment"
    | "saveAttachmentFile"
  >;
  now: () => string;
  idGenerator: () => string;
  originalAuthentication: Pick<OriginalAuthenticationPort, "read">;
  activeNativeWorkspace: (scope: { tenantId: string; workspaceId: string }) => Promise<Workspace | undefined>;
  recordWorkspaceActivity: WorkspaceActivity["recordWorkspaceActivity"];
};

export function createAttachmentServices(dependencies: AttachmentServicesDependencies) {
  const {
    repository,
    now,
    idGenerator,
    originalAuthentication,
    activeNativeWorkspace,
    recordWorkspaceActivity
  } = dependencies;

  const requireAttachmentAccess = async (input: {
    sessionToken: string;
    tenantKey: string;
    workspaceKey: string;
    write: boolean;
  }): Promise<{
    workspace: Workspace;
    actorAdminUserId: string;
    groupKeys: string[] | null;
  }> => {
    const currentSession = await requireActiveAdminSession(
      repository,
      input.sessionToken,
      now()
    );
    const workspace = await requireWorkspace(
      repository,
      input.tenantKey,
      input.workspaceKey
    );
    const fullScopeAssignments = currentSession.roleAssignments.filter(
      roleAssignment =>
        roleAssignment.role === "platform_admin" ||
        (roleAssignment.role === "tenant_admin" &&
          roleAssignment.tenantId === workspace.tenantId) ||
        ((roleAssignment.role === "workspace_admin" ||
          roleAssignment.role === "study_monitor") &&
          roleAssignment.workspaceId === workspace.workspaceId)
    );
    const groupScopeAssignments = currentSession.roleAssignments.filter(
      roleAssignment =>
        roleAssignment.role === "group_monitor" &&
        roleAssignment.workspaceId === workspace.workspaceId &&
        Boolean(roleAssignment.groupKey)
    );
    const applicableAssignments =
      fullScopeAssignments.length > 0
        ? fullScopeAssignments
        : groupScopeAssignments;

    if (applicableAssignments.length === 0) {
      throw new FirstSliceError(
        403,
        "attachment_management_role_required",
        "Attachment management requires administration or monitor access to the workspace."
      );
    }
    if (
      input.write &&
      !applicableAssignments.some(
        roleAssignment => roleAssignment.accessMode === "read_write"
      )
    ) {
      throw new FirstSliceError(
        403,
        "attachment_management_write_role_required",
        "Uploading or deleting attachment files requires read-write workspace access."
      );
    }

    return {
      workspace,
      actorAdminUserId: currentSession.adminUser.adminUserId,
      groupKeys:
        fullScopeAssignments.length > 0
          ? null
          : attachmentGroupKeys(groupScopeAssignments, input.write)
    };
  };

  const buildWorkspaceAttachmentTargets = async (
    workspace: Workspace
  ) => {
    const [attachmentFiles, testRuns, participantSessions, rosterEntries, releases] =
      await Promise.all([
        repository.listAttachmentFilesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listTestRunsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listParticipantSessionsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listParticipantRosterEntriesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listContentReleasesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        )
      ]);
    const sessionsById = new Map(
      participantSessions.map(session => [session.participantSessionId, session])
    );
    const releasesById = new Map(
      releases.map(release => [release.contentReleaseId, release])
    );
    const filesByAttachmentId = new Map<string, AttachmentFile[]>();
    for (const attachmentFile of attachmentFiles) {
      const files = filesByAttachmentId.get(attachmentFile.attachmentId) ?? [];
      files.push(attachmentFile);
      filesByAttachmentId.set(attachmentFile.attachmentId, files);
    }

    return testRuns
      .flatMap(testRun => {
        const participantSession = sessionsById.get(testRun.participantSessionId);
        const contentRelease = releasesById.get(testRun.contentReleaseId);
        const booklet = contentRelease?.runtimeSnapshot.bookletEntries.find(
          candidate => candidate.bookletKey === testRun.bookletKey
        );
        if (!participantSession || !booklet) {
          return [];
        }
        const rosterEntry = rosterEntries.find(
          candidate =>
            candidate.loginKey === participantSession.loginKey &&
            candidate.groupKey === participantSession.groupKey
        );

        return booklet.unitEntries.flatMap(unitEntry =>
          (unitEntry.requestedAttachments ?? []).map(request => {
            const attachmentId = attachmentStorageId(testRun.testRunId, unitEntry.unitKey, request.variableId);
            const files = (filesByAttachmentId.get(attachmentId) ?? []).sort(
              (left, right) =>
                left.createdAt.localeCompare(right.createdAt) ||
                left.attachmentFileId.localeCompare(right.attachmentFileId)
            );
            const latestFile = files.at(-1);
            const lastModified = latestFile
              ? Date.parse(latestFile.createdAt)
              : null;

            const attachment: WorkspaceAttachment = {
              attachmentId,
              tenantId: workspace.tenantId,
              workspaceId: workspace.workspaceId,
              participantSessionId: participantSession.participantSessionId,
              testRunId: testRun.testRunId,
              groupKey: participantSession.groupKey,
              loginKey: participantSession.loginKey,
              participantCode: participantSession.participantCode ?? null,
              groupLabel: rosterEntry?.groupLabel ?? participantSession.groupKey,
              personLabel:
                rosterEntry?.displayName?.trim() || participantSession.loginKey,
              bookletKey: booklet.bookletKey,
              testLabel: booklet.displayLabel,
              unitKey: unitEntry.unitKey,
              unitLabel: unitEntry.displayLabel,
              variableId: request.variableId,
              attachmentType: request.attachmentType,
              dataType: files.length > 0 ? "image" : "missing",
              attachmentFileIds: files.map(file => file.attachmentFileId),
              lastModified:
                lastModified !== null && Number.isFinite(lastModified)
                  ? lastModified
                  : null
            };
            return {attachment, originalUnitId: unitEntry.originalUnitId ?? unitEntry.unitKey};
          })
        );
      })
      .sort(
        ({attachment: left}, {attachment: right}) =>
          left.groupKey.localeCompare(right.groupKey) ||
          left.loginKey.localeCompare(right.loginKey) ||
          left.bookletKey.localeCompare(right.bookletKey) ||
          left.unitKey.localeCompare(right.unitKey) ||
          left.variableId.localeCompare(right.variableId) ||
          left.attachmentId.localeCompare(right.attachmentId)
      );
  };

  const buildWorkspaceAttachments = async (workspace: Workspace): Promise<WorkspaceAttachment[]> =>
    (await buildWorkspaceAttachmentTargets(workspace)).map(({attachment}) => attachment);

  const requireScopedAttachment = async (input: {
    workspace: Workspace;
    groupKeys: string[] | null;
    attachmentId: string;
  }) => {
    const attachmentId = input.attachmentId.trim();
    const target = (await buildWorkspaceAttachmentTargets(input.workspace)).find(
      ({attachment}) => attachment.attachmentId === attachmentId
    );
    if (!target) {
      throw new FirstSliceError(
        404,
        "attachment_not_found",
        "The requested attachment was not found."
      );
    }
    if (input.groupKeys && !input.groupKeys.includes(target.attachment.groupKey)) {
      throw new FirstSliceError(
        403,
        "attachment_group_scope_forbidden",
        "The attachment is outside the monitor's assigned groups."
      );
    }
    return target;
  };

  const normalizeAttachmentFileInput = (input: {
    fileName: string;
    mediaType: string;
    dataBase64: string;
  }): {
    fileName: string;
    mediaType: AttachmentFile["mediaType"];
    dataBase64: string;
    extension: "jpg" | "png";
  } => {
    const mediaType = input.mediaType.trim().toLowerCase();
    if (mediaType !== "image/jpeg" && mediaType !== "image/png") {
      throw new FirstSliceError(
        400,
        "attachment_media_type_invalid",
        "Attachment files must be PNG or JPEG images."
      );
    }
    const dataBase64 = input.dataBase64.replace(/\s+/g, "");
    if (
      !dataBase64 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
        dataBase64
      )
    ) {
      throw new FirstSliceError(
        400,
        "attachment_data_invalid",
        "Attachment image data must be valid base64."
      );
    }
    const bytes = Buffer.from(dataBase64, "base64");
    if (bytes.length > 10 * 1024 * 1024) {
      throw new FirstSliceError(
        413,
        "attachment_file_too_large",
        "Attachment images must not exceed 10 MiB."
      );
    }
    const validSignature =
      mediaType === "image/png"
        ? bytes.length >= 8 &&
          bytes.subarray(0, 8).equals(
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
          )
        : bytes.length >= 3 &&
          bytes[0] === 0xff &&
          bytes[1] === 0xd8 &&
          bytes[2] === 0xff;
    if (!validSignature) {
      throw new FirstSliceError(
        400,
        "attachment_image_signature_invalid",
        "Attachment image data does not match its declared media type."
      );
    }
    const fileName = input.fileName.trim().split(/[\\/]/).at(-1)?.trim() ?? "";
    if (!fileName || fileName.length > 255) {
      throw new FirstSliceError(
        400,
        "attachment_file_name_invalid",
        "Attachment filenames must contain between 1 and 255 characters."
      );
    }

    return {
      fileName,
      mediaType,
      dataBase64,
      extension: mediaType === "image/png" ? "png" : "jpg"
    };
  };

  const mutateAttachmentFile = async ({attachment, originalUnitId}: {attachment: WorkspaceAttachment; originalUnitId: string},
    change: AttachmentFileChange, occurredAt: string) => {
    const run = (await repository.listOriginalPersonTestIdentities(attachment))
      .find(row => row.testRunId === attachment.testRunId);
    if (run?.originalResultState?.bookletName) {
      const inventory = await repository.getOriginalTestAdministrationInventory(attachment.tenantId, attachment.workspaceId);
      const number = inventory.numbers.find(row => row.testRunId === run.testRunId &&
        row.participantSessionId === attachment.participantSessionId &&
        row.contentReleaseId === run.contentReleaseId);
      if (number) {
        await repository.mutateOriginalAttachment({
          testRunId: run.testRunId, participantSessionId: attachment.participantSessionId,
          tenantId: attachment.tenantId, workspaceId: attachment.workspaceId, contentReleaseId: run.contentReleaseId,
          unitName: attachment.unitKey, attachmentId: attachment.attachmentId, variableId: attachment.variableId,
          testNumber: number.testNumber, originalUnitId, occurredAt, change
        });
        return;
      }
    }
    if ('file' in change) await repository.saveAttachmentFile(change.file);
    else if (!await repository.deleteAttachmentFile(change.deleteFileId)) {
      throw new FirstSliceError(404, 'attachment_file_not_found', 'The requested attachment file was not found.');
    }
  };

  const attachmentOperations = (authorize: typeof requireAttachmentAccess): AttachmentPort => ({
    async listAttachments(input) {
      const access = await authorize({
        ...input,
        write: false
      });
      const requestedGroupKey = input.groupKey?.trim();
      if (
        requestedGroupKey &&
        access.groupKeys &&
        !access.groupKeys.includes(requestedGroupKey)
      ) {
        throw new FirstSliceError(
          403,
          "attachment_group_scope_forbidden",
          "The requested group is outside the monitor's assigned groups."
        );
      }
      return (await buildWorkspaceAttachments(access.workspace)).filter(
        attachment =>
          (!access.groupKeys || access.groupKeys.includes(attachment.groupKey)) &&
          (!requestedGroupKey || attachment.groupKey === requestedGroupKey)
      );
    },
    async getAttachment(input) {
      const access = await authorize({
        ...input,
        write: false
      });
      const {attachment} = await requireScopedAttachment({
        workspace: access.workspace,
        groupKeys: access.groupKeys,
        attachmentId: input.attachmentId
      });
      return attachment;
    },
    async uploadAttachmentFile(input) {
      const access = await authorize({
        ...input,
        write: true
      });
      const target = await requireScopedAttachment({
        workspace: access.workspace,
        groupKeys: access.groupKeys,
        attachmentId: input.attachmentId
      });
      const {attachment} = target;
      if (attachment.attachmentType !== "capture-image") {
        throw new FirstSliceError(
          409,
          "attachment_capture_type_unsupported",
          `Attachment type '${attachment.attachmentType || "unspecified"}' is retained for compatibility but does not support image capture.`
        );
      }
      const normalizedFile = normalizeAttachmentFileInput(input);
      const attachmentFile: AttachmentFile = {
        attachmentFileId: `image:${idGenerator()}.${normalizedFile.extension}`,
        attachmentId: attachment.attachmentId,
        tenantId: access.workspace.tenantId,
        workspaceId: access.workspace.workspaceId,
        fileName: normalizedFile.fileName,
        mediaType: normalizedFile.mediaType,
        dataBase64: normalizedFile.dataBase64,
        createdAt: now()
      };
      await mutateAttachmentFile(target, {file: attachmentFile}, attachmentFile.createdAt);
      await recordWorkspaceActivity({
        tenantId: access.workspace.tenantId,
        workspaceId: access.workspace.workspaceId,
        eventType: "attachment_file_uploaded",
        actorId: access.actorAdminUserId,
        subjectType: "test_run",
        subjectId: attachment.testRunId,
        summary: `Uploaded attachment image '${attachmentFile.fileName}' for '${attachment.loginKey}'.`,
        details: {
          attachmentId: attachment.attachmentId,
          attachmentFileId: attachmentFile.attachmentFileId,
          groupKey: attachment.groupKey,
          loginKey: attachment.loginKey,
          bookletKey: attachment.bookletKey,
          unitKey: attachment.unitKey,
          variableId: attachment.variableId,
          mediaType: attachmentFile.mediaType
        }
      });
      const current = await requireScopedAttachment({
        workspace: access.workspace,
        groupKeys: access.groupKeys,
        attachmentId: attachment.attachmentId
      });
      return current.attachment;
    },
    async getAttachmentFile(input) {
      const access = await authorize({
        ...input,
        write: false
      });
      const {attachment} = await requireScopedAttachment({
        workspace: access.workspace,
        groupKeys: access.groupKeys,
        attachmentId: input.attachmentId
      });
      const attachmentFile = await repository.getAttachmentFileById(
        input.attachmentFileId.trim()
      );
      if (
        !attachmentFile ||
        attachmentFile.attachmentId !== attachment.attachmentId ||
        attachmentFile.tenantId !== access.workspace.tenantId ||
        attachmentFile.workspaceId !== access.workspace.workspaceId
      ) {
        throw new FirstSliceError(
          404,
          "attachment_file_not_found",
          "The requested attachment file was not found."
        );
      }
      return attachmentFile;
    },
    async deleteAttachmentFile(input) {
      const access = await authorize({
        ...input,
        write: true
      });
      const target = await requireScopedAttachment({
        workspace: access.workspace,
        groupKeys: access.groupKeys,
        attachmentId: input.attachmentId
      });
      const {attachment} = target;
      const attachmentFile = await repository.getAttachmentFileById(
        input.attachmentFileId.trim()
      );
      if (
        !attachmentFile ||
        attachmentFile.attachmentId !== attachment.attachmentId ||
        attachmentFile.tenantId !== access.workspace.tenantId ||
        attachmentFile.workspaceId !== access.workspace.workspaceId
      ) {
        throw new FirstSliceError(
          404,
          "attachment_file_not_found",
          "The requested attachment file was not found."
        );
      }
      await mutateAttachmentFile(target, {deleteFileId: attachmentFile.attachmentFileId}, now());
      await recordWorkspaceActivity({
        tenantId: access.workspace.tenantId,
        workspaceId: access.workspace.workspaceId,
        eventType: "attachment_file_deleted",
        actorId: access.actorAdminUserId,
        subjectType: "test_run",
        subjectId: attachment.testRunId,
        summary: `Deleted attachment image '${attachmentFile.fileName}' for '${attachment.loginKey}'.`,
        details: {
          attachmentId: attachment.attachmentId,
          attachmentFileId: attachmentFile.attachmentFileId,
          groupKey: attachment.groupKey,
          loginKey: attachment.loginKey,
          bookletKey: attachment.bookletKey,
          unitKey: attachment.unitKey,
          variableId: attachment.variableId
        }
      });
      const current = await requireScopedAttachment({
        workspace: access.workspace,
        groupKeys: access.groupKeys,
        attachmentId: attachment.attachmentId
      });
      return current.attachment;
    }
  });

  const attachments = attachmentOperations(requireAttachmentAccess);

  const originalAttachments = createOriginalAttachmentPort({
    auth: originalAuthentication,
    workspace: async scope => {
      const workspace = await activeNativeWorkspace(scope);
      const tenant = workspace && (await repository.listTenants()).find(row => row.tenantId === workspace.tenantId && row.status === 'active');
      return workspace && tenant ? {...workspace, tenantKey: tenant.tenantKey} : undefined;
    },
    inventory: (tenantId, workspaceId) => repository.getOriginalTestAdministrationInventory(tenantId, workspaceId),
    attachments: buildWorkspaceAttachmentTargets,
    units: (tenantId, workspaceId, testRunIds) => repository.listOriginalUnitsByWorkspace(tenantId, workspaceId, testRunIds),
    scopedOperations: authorize => attachmentOperations(async request => {
      const access = await authorize(request.sessionToken);
      if (access.workspace.tenantKey !== request.tenantKey || access.workspace.workspaceKey !== request.workspaceKey) {
        throw new FirstSliceError(404, 'original_attachment_not_found', 'The requested attachment was not found.');
      }
      return access;
    })
  });

  return { attachments, originalAttachments };
}

export type AttachmentServices = ReturnType<typeof createAttachmentServices>;
