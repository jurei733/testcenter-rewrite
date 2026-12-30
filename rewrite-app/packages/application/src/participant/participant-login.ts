import type {
  ParticipantRosterEntry,
  ParticipantSession,
  Workspace
} from "@testcenter-rewrite-app/domain";
import { getActiveWorkspaceRelease } from "../active-workspace-release.js";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { ParticipantRuntimePort } from "../ports/participant-contracts.js";
import type { OriginalOperationalDefinition } from "../original-operational-login.js";
import {
  OriginalPersonIdentityConflictError,
  createOriginalPersonNameSuffix
} from "../original-person-identity.js";
import { resolveParticipantSessionValidUntil } from "../participant-expiry.js";
import {
  normalizeParticipantExecutionMode,
  resolveParticipantExecutionMode
} from "../participant-run-projection.js";
import {
  normalizeParticipantCode,
  participantRosterRequiresCode
} from "./participant-booklets.js";
import {
  normalizeOptionalParticipantTenantKey,
  normalizeParticipantLoginKey,
  normalizeParticipantWorkspaceKey
} from "./participant-login-input.js";
import {
  resolveUniqueWorkspaceByParticipantLoginKey,
  resolveUniqueWorkspaceByWorkspaceKey
} from "./participant-lookup.js";
import { assertParticipantAccessWindow } from "./participant-window.js";
import { verifyPassword } from "../password-hash.js";
import { getParticipantRosterBookletAssignments } from "../roster/roster-booklets.js";
import type { WorkspaceActivity } from "../workspace-activity.js";

type ParticipantLoginDependencies = {
  repository: Pick<FirstSliceRepository,
    | "bindOriginalLoginGroup"
    | "getOrCreateOriginalParticipantGroup"
    | "getParticipantLoginAttempt"
    | "getParticipantRosterPasswordHash"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listContentReleasesByWorkspace"
    | "listOperationalLoginMigrationCandidatesByWorkspace"
    | "listParticipantRosterEntriesByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listTenants"
    | "listWorkspacesByTenantId"
    | "recordParticipantLoginFailure"
    | "resetParticipantLoginAttempts"
    | "resolveOriginalParticipantSession"
    | "saveParticipantSession"
  >;
  now: () => string;
  idGenerator: () => string;
  recordWorkspaceActivity: WorkspaceActivity["recordWorkspaceActivity"];
  participantLoginMaxFailures: number;
  participantLoginFailureWindowMs: number;
  requireLoginPassword: boolean;
};

export function createParticipantLogin(dependencies: ParticipantLoginDependencies) {
  const {
    repository,
    now,
    idGenerator,
    recordWorkspaceActivity,
    participantLoginMaxFailures,
    participantLoginFailureWindowMs,
    requireLoginPassword
  } = dependencies;

  const authenticateParticipantCredentials = async (
    workspace: Workspace,
    rosterEntry: (Pick<ParticipantRosterEntry, 'loginKey' | 'groupKey' | 'groupLabel' | 'passwordRequired' | 'validFrom' | 'validTo' | 'originalLoginIdentity'> &
      Partial<Pick<OriginalOperationalDefinition, 'originalOperationalMode'>>) | null,
    loginKey: string,
    input: {password?: string; groupKey?: string}, nativeFirstFactor = false, nativeCredential?: {passwordHash:string|null}
  ) => {
    const signInTimestamp = now();
    // Original accepts the XML attribute but stores an empty label as NULL.
    // Its Login construction then fails before checking the password. Keep
    // that invalid stored metadata visible; never invent a group-key label.
    if (!nativeFirstFactor && rosterEntry?.groupLabel === "") {
      assertParticipantAccessWindow(rosterEntry, signInTimestamp);
      throw new FirstSliceError(500, "original_group_label_invalid", "The imported Original group label is empty.");
    }
    if (requireLoginPassword || rosterEntry?.passwordRequired || nativeFirstFactor) {
      const loginAttempt = await repository.getParticipantLoginAttempt(
        workspace.tenantId,
        workspace.workspaceId,
        loginKey
      );
      const loginAttemptExpiresAtMs = Date.parse(
        loginAttempt?.expiresAt ?? ""
      );
      const signInTimestampMs = Date.parse(signInTimestamp);
      if (
        loginAttempt &&
        loginAttempt.failedAttempts >= participantLoginMaxFailures &&
        Number.isFinite(loginAttemptExpiresAtMs) &&
        loginAttemptExpiresAtMs > signInTimestampMs
      ) {
        throw new FirstSliceError(
          429,
          "participant_login_rate_limited",
          "Too many failed participant login attempts. Try again later.",
          {
            retryAfterSeconds: Math.max(
              1,
              Math.ceil((loginAttemptExpiresAtMs - signInTimestampMs) / 1_000)
            ),
            maxFailures: participantLoginMaxFailures
          }
        );
      }
      // Source SessionController checks the failure cache before SessionDAO;
      // getLogin then checks the absolute window before verifying the password.
      // Preserve canonical participant credential-first behavior separately.
      if (nativeFirstFactor) {
        assertParticipantAccessWindow(rosterEntry, signInTimestamp);
        if (rosterEntry?.groupLabel === "") {
          throw new FirstSliceError(500, "original_group_label_invalid", "The imported Original group label is empty.");
        }
      }
      const passwordHash = nativeCredential === undefined ? await repository.getParticipantRosterPasswordHash(
        workspace.tenantId,
        workspace.workspaceId,
        loginKey
      ) : nativeCredential.passwordHash;
      // Original Mode::requiresPassword exempts only the imported Systemcheck role.
      const passwordlessSystemcheck = nativeCredential?.passwordHash === null && rosterEntry?.originalOperationalMode === 'sys-check-login';
      if (
        typeof input.password !== "string" ||
        (passwordHash ? !verifyPassword(input.password, passwordHash) :
          !(nativeFirstFactor && (!requireLoginPassword || passwordlessSystemcheck) && !rosterEntry?.passwordRequired && input.password === ""))
      ) {
        const failedAt = now();
        await repository.recordParticipantLoginFailure({
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          loginKey,
          attemptedAt: failedAt,
          expiresAt: new Date(
            Date.parse(failedAt) + participantLoginFailureWindowMs
          ).toISOString()
        });
        throw new FirstSliceError(
          401,
          "participant_password_invalid",
          `Password for participant '${loginKey}' is required or invalid.`
        );
      }
    }
    // Source creates login_session_groups after credential/absolute-window
    // validation, before the separate person-code step (which may fail).
    assertParticipantAccessWindow(rosterEntry, signInTimestamp);
    const requestedGroupKey = String(input.groupKey ?? "").trim();
    const groupKey = rosterEntry?.groupKey || requestedGroupKey || `group:${loginKey}`;
    const originalGroup = await repository.getOrCreateOriginalParticipantGroup({
      tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
      groupKey, groupLabel: rosterEntry?.groupLabel ?? groupKey, createdAt: signInTimestamp
    });
    if (!originalGroup) {
      throw new FirstSliceError(404, "workspace_not_found", "Participant workspace was not found.");
    }
    const nativeBinding = rosterEntry?.originalLoginIdentity
      ? await repository.bindOriginalLoginGroup({tenantId:workspace.tenantId,
          workspaceId:workspace.workspaceId,loginKey:rosterEntry.loginKey,groupKey,
          groupSnapshotKey:originalGroup.groupKey,authenticatedAt:signInTimestamp})
      : null;
    if (rosterEntry?.originalLoginIdentity && !nativeBinding) {
      throw new FirstSliceError(409, "participant_login_scope_changed", "The login group changed during authentication.");
    }
    return {signInTimestamp, requestedGroupKey, groupKey, nativeBinding};
  };

  const signInParticipant = async (
    input: Parameters<ParticipantRuntimePort['signIn']>[0],
    nativePrincipal?: {workspace:Workspace;rosterEntry:ParticipantRosterEntry;binding:import('@testcenter-rewrite-app/domain').OriginalLoginBinding}
  ): Promise<ParticipantSession> => {
    const tenantKey = normalizeOptionalParticipantTenantKey(input.tenantKey);
    const requestedWorkspaceKey = String(input.workspaceKey ?? "").trim();
    const loginKey = nativePrincipal?.rosterEntry.loginKey ?? normalizeParticipantLoginKey(input.loginKey);
    const workspace = nativePrincipal?.workspace ?? (requestedWorkspaceKey
      ? tenantKey
        ? await repository.getWorkspaceByScope(
            tenantKey,
            normalizeParticipantWorkspaceKey(requestedWorkspaceKey)
          )
        : await resolveUniqueWorkspaceByWorkspaceKey(
            repository,
            normalizeParticipantWorkspaceKey(requestedWorkspaceKey)
          )
      : await resolveUniqueWorkspaceByParticipantLoginKey(
          repository,
          loginKey,
          tenantKey
        ));

    if (!workspace) {
      throw new FirstSliceError(
        404,
        "workspace_not_found",
        tenantKey
          ? `Workspace '${requestedWorkspaceKey}' was not found in tenant '${tenantKey}'.`
          : `Workspace '${requestedWorkspaceKey}' was not found.`
      );
    }

    // An unqualified operational import is not permission to reuse an older
    // ordinary roster entry through the canonical sign-in either.
    if ((await repository.listOperationalLoginMigrationCandidatesByWorkspace(workspace.tenantId,workspace.workspaceId)).some(login=>login.loginKey===loginKey)) {
      throw new FirstSliceError(403,'participant_operational_identity_forbidden','An operational native identity cannot sign in as a canonical participant.');
    }
    const activeRelease = nativePrincipal ? null : await getActiveWorkspaceRelease(
      repository,
      workspace.tenantId,
      workspace.workspaceId
    );

    if (!activeRelease && !nativePrincipal) {
      throw new FirstSliceError(
        409,
        "workspace_has_no_active_content_release",
        `Workspace '${workspace.workspaceKey}' has no active content release.`
      );
    }

    // A native principal already carries its verified entry and binding.
    const participantRosterEntries = nativePrincipal ? [] :
      await repository.listParticipantRosterEntriesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
    const rosterEntry = nativePrincipal?.rosterEntry ??
      participantRosterEntries.find(entry => entry.loginKey === loginKey) ?? null;
    if (participantRosterEntries.length > 0 && !rosterEntry) {
      throw new FirstSliceError(
        401,
        "participant_login_invalid",
        "Participant login is invalid."
      );
    }
    const {signInTimestamp, requestedGroupKey, groupKey, nativeBinding} = nativePrincipal
      ? {signInTimestamp: now(), requestedGroupKey: '', groupKey: nativePrincipal.binding.groupKey, nativeBinding: nativePrincipal.binding}
      : await authenticateParticipantCredentials(workspace, rosterEntry, loginKey, input);
    if (nativePrincipal) assertParticipantAccessWindow(rosterEntry, signInTimestamp);
    const matchesLogin = (session: ParticipantSession): boolean => nativeBinding
      ? session.originalLoginKey === nativeBinding.loginKey
      : session.loginKey === loginKey && session.originalLoginKey === undefined;
    const participantCode = nativeBinding ? String(input.participantCode ?? "") : String(input.participantCode ?? "").trim();
    const codeRequired = participantRosterRequiresCode(rosterEntry);
    if (codeRequired && !participantCode) {
      throw new FirstSliceError(
        409,
        "participant_code_required",
        `Participant '${loginKey}' must enter the assigned participant code.`,
        {
          customTexts: rosterEntry?.customTexts ?? {},
          viewSettings: rosterEntry?.viewSettings ?? {}
        }
      );
    }
    const matchedParticipantCode = codeRequired
      ? getParticipantRosterBookletAssignments(rosterEntry)
          .flatMap(assignment => assignment.accessCodes ?? [])
          .find(code =>
            nativeBinding
              ? code.replace(/[A-Z]/g,letter=>letter.toLowerCase()) === participantCode.replace(/[A-Z]/g,letter=>letter.toLowerCase())
              : normalizeParticipantCode(code) === normalizeParticipantCode(participantCode)
          )
      : undefined;
    if ((codeRequired && matchedParticipantCode === undefined) || (nativePrincipal && !codeRequired && participantCode !== '')) {
      throw new FirstSliceError(
        400,
        "participant_code_invalid",
        "The participant code is invalid.",
        {
          customTexts: rosterEntry?.customTexts ?? {},
          viewSettings: rosterEntry?.viewSettings ?? {}
        }
      );
    }
    const effectiveParticipantCode = matchedParticipantCode === undefined ? null : nativeBinding ? participantCode : matchedParticipantCode;
    const executionMode = resolveParticipantExecutionMode(
      rosterEntry?.executionMode
    );

    const workspaceParticipantSessions = nativeBinding ? [] :
      await repository.listParticipantSessionsByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
    const loginSessions = workspaceParticipantSessions
      .filter(
        participantSession =>
          matchesLogin(participantSession) &&
          normalizeParticipantCode(participantSession.participantCode) ===
            normalizeParticipantCode(effectiveParticipantCode)
      )
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    const accessStartedAt = nativeBinding ? signInTimestamp : loginSessions[0]?.createdAt ?? signInTimestamp;
    const validUntil = resolveParticipantSessionValidUntil(
      rosterEntry,
      accessStartedAt
    );
    assertParticipantAccessWindow(rosterEntry, signInTimestamp, validUntil);

    const reusableSession = executionMode.alwaysNewSession || nativeBinding
      ? undefined
      : workspaceParticipantSessions
          .filter(
            participantSession =>
              matchesLogin(participantSession) &&
              participantSession.groupKey === groupKey &&
              normalizeParticipantCode(participantSession.participantCode) ===
                normalizeParticipantCode(effectiveParticipantCode) &&
              participantSession.contentReleaseId ===
                activeRelease?.contentReleaseId &&
              normalizeParticipantExecutionMode(
                participantSession.executionMode
              ) === executionMode.mode &&
              participantSession.status !== "closed"
          )
          .sort((left, right) =>
            right.createdAt.localeCompare(left.createdAt)
          )[0];

    if (reusableSession) {
      await recordWorkspaceActivity({
        tenantId: reusableSession.tenantId,
        workspaceId: reusableSession.workspaceId,
        eventType: "participant_signed_in",
        subjectType: "participant_session",
        subjectId: reusableSession.participantSessionId,
        summary: `Participant '${reusableSession.loginKey}' re-entered an existing session.`,
        details: {
          loginKey: reusableSession.loginKey,
          groupKey: reusableSession.groupKey,
          contentReleaseId: reusableSession.contentReleaseId,
          participantCodeRequired: codeRequired,
          executionMode: executionMode.mode,
          rosterDefaultUsed: !requestedGroupKey && Boolean(rosterEntry),
          reused: true
        }
      });
      if (!nativePrincipal) await repository.resetParticipantLoginAttempts(
        workspace.tenantId,
        workspace.workspaceId,
        loginKey
      );
      return reusableSession;
    }

    let participantSession: ParticipantSession = {
      participantSessionId: idGenerator(),
      tenantId: workspace.tenantId,
      workspaceId: workspace.workspaceId,
      contentReleaseId: activeRelease?.contentReleaseId ?? null,
      loginKey: nativeBinding?.loginKey ?? loginKey,
      ...(nativeBinding ? {originalLoginKey:nativeBinding.loginKey,
        originalNameSuffix:createOriginalPersonNameSuffix(effectiveParticipantCode,executionMode.alwaysNewSession)} : {}),
      groupKey,
      participantCode: effectiveParticipantCode,
      executionMode: executionMode.mode,
      status: "signed_in",
      validUntil,
      createdAt: signInTimestamp
    };
    let nativeReused=false;
    if(nativeBinding){
      try{
        const resolved=await repository.resolveOriginalParticipantSession(participantSession,
          person=>assertParticipantAccessWindow(rosterEntry,signInTimestamp,person.validUntil));
        if(!resolved)throw new FirstSliceError(409,"participant_login_scope_changed","The native person workspace changed during authentication.");
        participantSession=resolved.participantSession;nativeReused=!resolved.created;
      }catch(error){
        if(error instanceof OriginalPersonIdentityConflictError)throw new FirstSliceError(409,"original_person_identity_conflict",error.message);
        throw error;
      }
    }else await repository.saveParticipantSession(participantSession);
    await recordWorkspaceActivity({
      tenantId: workspace.tenantId,
      workspaceId: workspace.workspaceId,
      eventType: "participant_signed_in",
      subjectType: "participant_session",
      subjectId: participantSession.participantSessionId,
      summary: nativeReused?`Participant '${participantSession.loginKey}' re-entered an existing session.`:`Participant '${participantSession.loginKey}' signed in.`,
      details: {
        loginKey: participantSession.loginKey,
        groupKey: participantSession.groupKey,
        contentReleaseId: participantSession.contentReleaseId,
        participantCodeRequired: codeRequired,
        executionMode: executionMode.mode,
        rosterDefaultUsed: !requestedGroupKey && Boolean(rosterEntry),
        ...(nativeReused?{reused:true}:{})
      }
    });
    if (!nativePrincipal) await repository.resetParticipantLoginAttempts(
      workspace.tenantId,
      workspace.workspaceId,
      loginKey
    );
    return participantSession;
  };

  return { authenticateParticipantCredentials, signInParticipant };
}

export type ParticipantLogin = ReturnType<typeof createParticipantLogin>;
