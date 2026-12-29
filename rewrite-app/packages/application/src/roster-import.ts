import {
  parseOriginalTestcenterOperationalLogins,
  parseParticipantRosterText
} from "@testcenter-rewrite-app/contracts/participant-roster";
import type {
  OriginalTestcenterOperationalLoginCandidate
} from "@testcenter-rewrite-app/contracts/participant-roster";
import { defaultParticipantExecutionMode } from "@testcenter-rewrite-app/domain";
import type { ParticipantRosterEntry, Workspace } from "@testcenter-rewrite-app/domain";
import { DOMParser } from "@xmldom/xmldom";
import { getActiveWorkspaceRelease } from "./active-workspace-release.js";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import { collectOriginalMonitorProfiles } from "./original-monitor-profile.js";
import { originalStudyMonitorDefinition, originalStudyMonitorLockable } from "./original-monitor-store.js";
import { readOriginalPhysicalTesttakers } from "./original-workspace-content-type.js";
import type { OriginalWorkspaceWriteAuthority } from "./original-workspace-write.js";
import { normalizeParticipantAccessBoundary } from "./participant-access-window.js";
import { resolveParticipantSessionValidUntil } from "./participant-expiry.js";
import { hashRosterEntries } from "./password-hash.js";
import { inspectParticipantRosterJsonSource } from "./roster/participant-roster-source.js";
import type { ParticipantRosterDocument } from "./roster/participant-roster-source.js";
import { buildParticipantRosterReadItems } from "./roster/roster-booklets.js";
import type { projectOriginalWorkspaceFile } from "./source/workspace-file-projection.js";
import type { WorkspaceActivity } from "./workspace-activity.js";
import { readWorkspaceFileSnapshot } from "./workspace-file-snapshot.js";
import type { WorkspaceFileReader } from "./workspace-file-snapshot.js";
import { requireWorkspace } from "./workspace-scope.js";
import { xmlElementLocalName } from "./xml/elements.js";
import { validateTestcenterXmlSourceDocument } from "./xml/xml-source-validation.js";
import type { XmlValidationContext } from "./xml/xml-source-validation.js";

type RosterImportDependencies = {
  repository: WorkspaceFileReader & Pick<FirstSliceRepository,
    | "getApplicationAssetByOriginalName"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listContentReleasesByWorkspace"
    | "listParticipantRosterEntriesByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "replaceOperationalLoginMigrationCandidatesByWorkspace"
    | "saveParticipantRosterEntry"
    | "updateParticipantSessionValidity"
  >;
  xmlValidationContext: XmlValidationContext;
  now: () => string;
  idGenerator: () => string;
  participantAccessTimeZone: string;
  requireLoginPassword: boolean;
  projectWorkspaceFile: typeof projectOriginalWorkspaceFile;
  recordWorkspaceActivity: WorkspaceActivity["recordWorkspaceActivity"];
};

export function createRosterImport(dependencies: RosterImportDependencies) {
  const {
    repository,
    xmlValidationContext,
    now,
    idGenerator,
    participantAccessTimeZone,
    requireLoginPassword,
    projectWorkspaceFile,
    recordWorkspaceActivity
  } = dependencies;

  const readRosterCatalog = (workspace: Pick<Workspace, 'tenantId' | 'workspaceId'>) =>
    readWorkspaceFileSnapshot(repository, workspace, 'testtakers');

  const readPhysicalRoster = async (workspace: Workspace) => {
    const {sources, revision} = readOriginalPhysicalTesttakers(await readRosterCatalog(workspace));
    const documents = sources.flatMap(source => {
      const file = projectWorkspaceFile(source);
      return file.fileType === 'Testtakers' && file.sourceText !== null ? [{
        sourcePackageId: source.sourcePackageId,
        sourceFileName: file.fileName,
        rosterText: file.sourceText
      }] : [];
    });
    return {documents, revision};
  };

  const physicalRosterConflict = () => new FirstSliceError(409, 'workspace_file_roster_conflict',
    'Testtakers files changed during registration. Refresh and retry.');

  const importParticipantRosterDocumentsForWorkspace = async (input: {
    tenantKey: string;
    workspaceKey: string;
    rosterDocuments: ParticipantRosterDocument[];
    sourcePackageId?: string;
    importJobId?: string;
    physicalRoster?: {revision: string; siblingDocuments?: ParticipantRosterDocument[]};
    authority?: OriginalWorkspaceWriteAuthority;
  }) => {
    const workspace = await requireWorkspace(
      repository,
      input.tenantKey,
      input.workspaceKey
    );
    const parsedEntries = [] as ReturnType<typeof parseParticipantRosterText>;
    const operationalLoginCandidates: OriginalTestcenterOperationalLoginCandidate[] = [];
    const importedOperationalLoginCandidates: OriginalTestcenterOperationalLoginCandidate[] = [];
    const nativeEntries = new Set<ReturnType<typeof parseParticipantRosterText>[number]>();
    const nativeOperationalEntries = new Set<OriginalTestcenterOperationalLoginCandidate>();
    const nativeOperationalPasswords = new Map<OriginalTestcenterOperationalLoginCandidate, {password: string; profiles: import('@testcenter-rewrite-app/contracts').OriginalMonitorProfile[]}>();

    const importedDocuments = new Set(input.rosterDocuments);
    for (const rosterDocument of [...input.rosterDocuments, ...(input.physicalRoster?.siblingDocuments ?? [])]) {
      const isImportedDocument = importedDocuments.has(rosterDocument);
      const jsonInspection = inspectParticipantRosterJsonSource(
        rosterDocument.rosterText
      );
      if (jsonInspection.status === "invalid") {
        throw new FirstSliceError(
          400,
          "participant_roster_json_invalid",
          `Participant roster '${rosterDocument.sourceFileName}' is structurally invalid Testtakers JSON: ${jsonInspection.reason}.`,
          {
            sourceFileName: rosterDocument.sourceFileName,
            reason: jsonInspection.reason
          }
        );
      }
      if (
        typeof rosterDocument.rosterText === "string" &&
        rosterDocument.rosterText.trimStart().startsWith("<")
      ) {
        const xmlDiagnostics = validateTestcenterXmlSourceDocument(
          rosterDocument.rosterText,
          rosterDocument.sourceFileName,
          xmlValidationContext
        );
        if (xmlDiagnostics.some(diagnostic => diagnostic.severity === "error")) {
          throw new FirstSliceError(
            400,
            "participant_roster_xml_invalid",
            `Participant roster '${rosterDocument.sourceFileName}' failed Original Testcenter compatibility validation.`,
            { diagnostics: xmlDiagnostics }
          );
        }
      }
      // Sibling files already own their participants. Only their operational
      // Logins are needed for this workspace-wide credential replacement.
      const documentEntries = isImportedDocument ? parseParticipantRosterText(rosterDocument.rosterText) : [];
      const documentOperationalEntries = parseOriginalTestcenterOperationalLogins(rosterDocument.rosterText);
      // Only the server-validated Original XML path can establish native identity.
      // JSON flags and legacy XML cannot opt into this storage relationship.
      if (xmlValidationContext.profile === "original-19" && typeof rosterDocument.rosterText === "string" &&
          rosterDocument.rosterText.trimStart().startsWith("<")) {
        const root = new DOMParser().parseFromString(rosterDocument.rosterText, "application/xml").documentElement;
        if (root && xmlElementLocalName(root) === "Testtakers") {
          for (const entry of documentEntries) nativeEntries.add(entry);
          for (const entry of documentOperationalEntries) {
            nativeOperationalEntries.add(entry);
            const elements = Array.from(root.getElementsByTagName('*')).filter(element =>
              xmlElementLocalName(element) === 'Login' && element.getAttribute('name') === entry.loginKey &&
              element.getAttribute('mode') === entry.loginMode);
            if (elements.length !== 1) throw new FirstSliceError(400, 'original_operational_login_invalid', 'Native operational login identity is ambiguous.');
            const password = elements[0]!.getAttribute('pw') ?? '';
            nativeOperationalPasswords.set(entry, {password, profiles: collectOriginalMonitorProfiles(root, elements[0]!)});
          }
        }
      }
      parsedEntries.push(...documentEntries);
      operationalLoginCandidates.push(...documentOperationalEntries);
      if (isImportedDocument) importedOperationalLoginCandidates.push(...documentOperationalEntries);
    }

    if (parsedEntries.length === 0 && importedOperationalLoginCandidates.length === 0) {
      throw new FirstSliceError(
        400,
        "participant_roster_empty",
        "Participant roster did not contain any participant login entries."
      );
    }

    // Validate the complete input before changing any stored roster row or
    // migration candidate. Original Testcenter 19 exempts only sys-check-login.
    if (requireLoginPassword) {
      const passwordlessLoginKeys = [
        ...parsedEntries.filter(entry => !entry.password).map(entry => entry.loginKey),
        ...operationalLoginCandidates
          .filter(candidate => candidate.loginMode !== "sys-check-login" &&
            !candidate.passwordRequired)
          .map(candidate => candidate.loginKey)
      ];
      if (passwordlessLoginKeys.length > 0) {
        throw new FirstSliceError(
          400,
          "participant_roster_password_required",
          "Testtakers contain logins without passwords, but passwords are required on this instance.",
          { loginKeys: passwordlessLoginKeys }
        );
      }
    }

    const seenLoginKeys = new Set<string>();
    const seenFoldedLoginKeys = new Map<string, boolean>();
    for (const {loginKey,native} of [
      ...parsedEntries.map(entry => ({loginKey:entry.loginKey,native:nativeEntries.has(entry)})),
      ...operationalLoginCandidates.map(entry => ({loginKey:entry.loginKey,native:nativeOperationalEntries.has(entry)}))
    ]) {
      // Original logins.name and login_sessions.name compare exactly. German
      // case/composition collation applies to groups and person suffixes only.
      const normalizedLoginKey = loginKey.toLocaleLowerCase("en-US");
      if (seenLoginKeys.has(loginKey) || seenFoldedLoginKeys.has(normalizedLoginKey) &&
          (!native || !seenFoldedLoginKeys.get(normalizedLoginKey))) {
        throw new FirstSliceError(
          400,
          "participant_roster_login_duplicate",
          `Participant roster contains duplicate login '${loginKey}'.`
        );
      }
      seenLoginKeys.add(loginKey);
      seenFoldedLoginKeys.set(normalizedLoginKey,native);
    }

    const referencedAssetNames = Array.from(
      new Set(
        [...parsedEntries, ...operationalLoginCandidates].flatMap(entry =>
          [...Object.values(entry.assetAssignments ?? {}),...Object.values(entry.originalAssetAssignmentLayers?.group??{}),...Object.values(entry.originalAssetAssignmentLayers?.user??{})]
        )
      )
    ).sort();
    const missingAssetNames: string[] = [];
    for (const originalName of referencedAssetNames) {
      if (!(await repository.getApplicationAssetByOriginalName(originalName))) {
        missingAssetNames.push(originalName);
      }
    }
    if (missingAssetNames.length > 0) {
      throw new FirstSliceError(
        400,
        "participant_roster_asset_missing",
        `Participant roster references missing application asset${missingAssetNames.length === 1 ? "" : "s"}: ${missingAssetNames.join(", ")}.`,
        { missingAssetNames }
      );
    }

    const normalizedParsedEntries = parsedEntries.map(parsedEntry => {
      const validFrom = normalizeParticipantAccessBoundary(
        parsedEntry.validFrom,
        participantAccessTimeZone
      );
      const validTo = normalizeParticipantAccessBoundary(
        parsedEntry.validTo,
        participantAccessTimeZone
      );
      if (parsedEntry.validFrom && !validFrom) {
        throw new FirstSliceError(
          400,
          "participant_roster_valid_from_invalid",
          `Participant '${parsedEntry.loginKey}' has an invalid valid-from timestamp.`
        );
      }
      if (parsedEntry.validTo && !validTo) {
        throw new FirstSliceError(
          400,
          "participant_roster_valid_to_invalid",
          `Participant '${parsedEntry.loginKey}' has an invalid valid-to timestamp.`
        );
      }
      if (validFrom && validTo && Date.parse(validFrom) > Date.parse(validTo)) {
        throw new FirstSliceError(
          400,
          "participant_roster_access_window_invalid",
          `Participant '${parsedEntry.loginKey}' has a valid-from timestamp after valid-to.`
        );
      }
      return { parsedEntry, validFrom, validTo };
    });

    // Delay expensive credential derivation until the complete import has passed validation.
    const operational = await hashRosterEntries([...nativeOperationalPasswords], ([, login]) => login.password);
    const nativeOperationalLogins = operational.map(({entry: [login, {profiles}], passwordHash}) => ({
      loginKey: login.loginKey, loginMode: login.loginMode, passwordHash, originalMonitorProfiles: profiles
    }));
    const participants = await hashRosterEntries(normalizedParsedEntries, item => item.parsedEntry.password);

    const existingEntries =
      await repository.listParticipantRosterEntriesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
    const entriesByLoginKey = new Map(
      existingEntries.map(entry => [entry.loginKey, entry])
    );
    let importedCount = 0;
    let updatedCount = 0;

    for (const {entry: {parsedEntry, validFrom, validTo}, passwordHash} of participants) {
      const existingEntry = entriesByLoginKey.get(parsedEntry.loginKey);
      const participantRosterEntry: ParticipantRosterEntry = {
        participantRosterEntryId:
          existingEntry?.participantRosterEntryId ?? idGenerator(),
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        loginKey: parsedEntry.loginKey,
        ...(nativeEntries.has(parsedEntry) ? {
          originalLoginIdentity: true as const,
          originalStudyMonitorMembership: input.physicalRoster ? 'physical' as const : null
        } : {}),
        executionMode:
          parsedEntry.executionMode ??
          existingEntry?.executionMode ??
          defaultParticipantExecutionMode,
        groupKey: parsedEntry.groupKey,
        ...(typeof parsedEntry.groupLabel === "string"
          ? { groupLabel: parsedEntry.groupLabel }
          : {}),
        bookletKey: parsedEntry.bookletKey,
        ...(parsedEntry.bookletKeys?.length
          ? { bookletKeys: parsedEntry.bookletKeys }
          : {}),
        ...(parsedEntry.bookletStatePresets
          ? { bookletStatePresets: parsedEntry.bookletStatePresets }
          : {}),
        ...(parsedEntry.bookletAssignments?.length
          ? { bookletAssignments: parsedEntry.bookletAssignments }
          : {}),
        displayName: parsedEntry.displayName,
        passwordRequired: Boolean(parsedEntry.password),
        validFrom,
        validTo,
        validForMinutes: parsedEntry.validForMinutes ?? null,
        customTexts: parsedEntry.customTexts ?? {},
        viewSettings: parsedEntry.viewSettings ?? {},
        ...(parsedEntry.originalAssetAssignmentLayers?{originalAssetAssignmentLayers:parsedEntry.originalAssetAssignmentLayers}:{}),
        ...(parsedEntry.assetAssignments &&
        Object.keys(parsedEntry.assetAssignments).length > 0
          ? { assetAssignments: parsedEntry.assetAssignments }
          : {}),
        importedAt: now()
      };

      if (!input.physicalRoster && originalStudyMonitorLockable(participantRosterEntry)) {
        participantRosterEntry.originalStudyMonitorMembership = originalStudyMonitorDefinition(participantRosterEntry);
      }

      await repository.saveParticipantRosterEntry(
        participantRosterEntry,
        passwordHash,
        input.authority
      );
      entriesByLoginKey.set(parsedEntry.loginKey, participantRosterEntry);
      if (existingEntry) {
        updatedCount += 1;
      } else {
        importedCount += 1;
      }
    }

    const participantSessions =
      await repository.listParticipantSessionsByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
    const accessStartedAtByLoginAndCode = new Map<string, string>();
    for (const participantSession of participantSessions) {
      const accessKey = `${participantSession.loginKey}\u0000${participantSession.participantCode ?? ""}`;
      const currentStartedAt = accessStartedAtByLoginAndCode.get(accessKey);
      if (
        !currentStartedAt ||
        participantSession.createdAt.localeCompare(currentStartedAt) < 0
      ) {
        accessStartedAtByLoginAndCode.set(accessKey, participantSession.createdAt);
      }
    }
    for (const participantSession of participantSessions) {
      const rosterEntry = entriesByLoginKey.get(participantSession.loginKey);
      if (!rosterEntry) {
        continue;
      }
      const validUntil = resolveParticipantSessionValidUntil(
        rosterEntry,
        accessStartedAtByLoginAndCode.get(
          `${participantSession.loginKey}\u0000${participantSession.participantCode ?? ""}`
        ) ?? participantSession.createdAt
      );
      if (validUntil !== participantSession.validUntil) {
        await repository.updateParticipantSessionValidity({participantSessionId: participantSession.participantSessionId,
          tenantId: participantSession.tenantId, workspaceId: participantSession.workspaceId, validUntil}, input.authority);
      }
    }

    // A direct participant-only import carries no native operational roster.
    // Preserve the current credential projection without rebuilding it from XML.
    const preserveExistingNativeLogins = input.sourcePackageId === undefined &&
      nativeEntries.size === 0 && operationalLoginCandidates.length === 0;
    const registered = await repository.replaceOperationalLoginMigrationCandidatesByWorkspace(
      workspace.tenantId,
      workspace.workspaceId,
      operationalLoginCandidates,
      nativeOperationalLogins,
      input.physicalRoster?.revision,
      preserveExistingNativeLogins,
      input.authority
    );
    if (!registered) throw physicalRosterConflict();

    const migrationOnly = parsedEntries.length === 0;
    await recordWorkspaceActivity({
      tenantId: workspace.tenantId,
      workspaceId: workspace.workspaceId,
      eventType: "participant_roster_imported",
      subjectType: "workspace",
      subjectId: workspace.workspaceId,
      summary: migrationOnly
        ? `Classified ${importedOperationalLoginCandidates.length} operational login candidate${importedOperationalLoginCandidates.length === 1 ? "" : "s"} for explicit account migration.`
        : `Imported ${importedCount} and updated ${updatedCount} participant roster entries.`,
      details: {
        importedCount,
        updatedCount,
        parsedCount: parsedEntries.length,
        migrationOnly,
        operationalLoginCandidateCount: importedOperationalLoginCandidates.length,
        ...(input.sourcePackageId
          ? {
              sourcePackageId: input.sourcePackageId,
              importJobId: input.importJobId ?? null,
              sourceFileNames: input.rosterDocuments.map(
                rosterDocument => rosterDocument.sourceFileName
              )
            }
          : {})
      }
    }, input.authority);

    return {
      importedCount,
      updatedCount,
      operationalLoginCandidates: importedOperationalLoginCandidates,
      items: buildParticipantRosterReadItems(
        Array.from(entriesByLoginKey.values()),
        await getActiveWorkspaceRelease(
          repository,
          workspace.tenantId,
          workspace.workspaceId
        )
      )
    };
  };

  return {
    readRosterCatalog,
    readPhysicalRoster,
    physicalRosterConflict,
    importParticipantRosterDocumentsForWorkspace
  };
}

export type RosterImport = ReturnType<typeof createRosterImport>;
