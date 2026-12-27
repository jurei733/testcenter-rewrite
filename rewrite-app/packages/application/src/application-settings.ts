import { applicationAssetSlotNames, defaultApplicationSettings } from "@testcenter-rewrite-app/domain";
import type {
  AdminAuditEvent,
  ApplicationAsset,
  ApplicationSettings
} from "@testcenter-rewrite-app/domain";
import { requireActiveAdminSession, requireAdminRole } from "./admin-access.js";
import type { AdminSessionReader } from "./admin-access.js";
import { normalizeApplicationAssetInput } from "./application-asset-input.js";
import { resolveApplicationAssetAssignmentIds } from "./application-asset-mutation.js";
import {
  normalizeApplicationContentHtml,
  normalizeApplicationCustomTexts,
  normalizeGlobalWarningExpiration,
  normalizeGlobalWarningText
} from "./application-text.js";
import {
  normalizeApplicationLogo,
  normalizeApplicationTheme,
  normalizeApplicationTitle
} from "./application-theme.js";
import { FirstSliceError } from "./first-slice-error.js";
import type { ApplicationSettingsPort } from "./ports/administration-contracts.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import { nativeAppConfigPatch } from "./native-app-config.js";
import type { ApplicationSettingsPatch } from "./native-app-config.js";

type ApplicationSettingsDependencies = {
  repository: AdminSessionReader & Pick<FirstSliceRepository,
    | "getApplicationSettings"
    | "listApplicationAssets"
    | "getOriginalApplicationAssets"
    | "getApplicationAssetById"
    | "getApplicationAssetByOriginalName"
    | "saveApplicationAsset"
    | "mutateApplicationAssetDeletion"
    | "mutateApplicationSettings"
  >;
  now: () => string;
  idGenerator: () => string;
  participantAccessTimeZone: string;
  recordAdminAuditEvent: (input: {
    eventType: AdminAuditEvent["eventType"];
    actorAdminUserId: string;
    summary: string;
    details: Record<string, unknown>;
  }) => Promise<void>;
};

export function createApplicationSettings(dependencies: ApplicationSettingsDependencies) {
  const { repository, now, idGenerator, participantAccessTimeZone, recordAdminAuditEvent } = dependencies;

  const updateApplicationSettings = async (
    sessionToken: string,
    patchFields: (previous: ApplicationSettings) => ApplicationSettingsPatch,
    mode: "replace" | "patch" | "native-patch" = "replace",
    assetAssignmentIds?: ApplicationSettings["assetAssignments"],
    expectedAssetAssignmentIds?: ApplicationSettings["assetAssignments"]
  ): Promise<ApplicationSettings> => {
    const currentSession = await requireActiveAdminSession(
      repository,
      sessionToken,
      now(),
      { enforceAccessWindow: mode === "native-patch" }
    );
    requireAdminRole(currentSession.roleAssignments, ["platform_admin"]);
    const originalPatch = mode !== "replace";
    return repository.mutateApplicationSettings((previous, catalog) => {
      const previousSettings = previous ?? defaultApplicationSettings;
      const input = patchFields(previousSettings);
      let assignments = input.assetAssignments;
      if (expectedAssetAssignmentIds !== undefined && assetAssignmentIds === undefined) {
        throw new FirstSliceError(400, "application_asset_assignment_invalid", "An assignment snapshot requires selected asset IDs.");
      }
      if (assetAssignmentIds !== undefined) {
        if (assignments !== undefined) {
          throw new FirstSliceError(400, "application_asset_assignment_invalid", "Use asset IDs or names for an assignment update.");
        }
        if (!catalog) throw new Error("Missing application asset catalog boundary.");
        // Resolve IDs while holding the same write boundary as deletion and upload.
        const assets = catalog.map(row => row.asset);
        assignments = resolveApplicationAssetAssignmentIds(assetAssignmentIds, assets);
        if (expectedAssetAssignmentIds !== undefined) {
          // Compare under the same lock as the replacement. Unrelated setting
          // changes and a different slot order do not invalidate this editor.
          const expected = resolveApplicationAssetAssignmentIds(expectedAssetAssignmentIds, assets);
          const current = previousSettings.assetAssignments;
          if (Object.keys(current).length !== Object.keys(expected).length ||
            Object.entries(expected).some(([slot, name]) =>
              !Object.hasOwn(current, slot) || current[slot as keyof typeof current] !== name)) {
            throw new FirstSliceError(409, "application_asset_assignments_changed", "The application asset assignments have changed.");
          }
        }
      }
      const updatedSettings: ApplicationSettings = {
        appTitle: originalPatch && input.appTitle === undefined ? previousSettings.appTitle : normalizeApplicationTitle(input.appTitle),
        mainLogo:
          input.mainLogo === undefined
            ? previousSettings.mainLogo
            : normalizeApplicationLogo(input.mainLogo),
        themeName:
          input.themeName === undefined
            ? previousSettings.themeName
            : normalizeApplicationTheme(input.themeName),
        introHtml:
          input.introHtml === undefined
            ? previousSettings.introHtml
            : normalizeApplicationContentHtml(input.introHtml, "intro"),
        legalNoticeHtml:
          input.legalNoticeHtml === undefined
            ? previousSettings.legalNoticeHtml
            : normalizeApplicationContentHtml(
                input.legalNoticeHtml,
                "legal_notice"
              ),
        privacyNotice:
          input.privacyNotice === undefined
            ? previousSettings.privacyNotice
            : normalizeApplicationContentHtml(
                input.privacyNotice,
                "privacy_notice"
              ),
        accessibilityNotice:
          input.accessibilityNotice === undefined
            ? previousSettings.accessibilityNotice
            : normalizeApplicationContentHtml(
                input.accessibilityNotice,
                "accessibility_notice"
              ),
        customTexts:
          input.customTexts === undefined
            ? previousSettings.customTexts
            : normalizeApplicationCustomTexts(
                input.customTexts,
                originalPatch ? previousSettings.customTexts : undefined,
                mode === "native-patch"
              ),
        assetAssignments: assignments === undefined ? previousSettings.assetAssignments :
          Object.fromEntries(Object.entries(assignments).map(([slot,originalName]) => {
            if ((!(applicationAssetSlotNames as readonly string[]).includes(slot) && (previousSettings.assetAssignments as Record<string,string>)[slot] !== originalName) || typeof originalName !== "string" || !originalName) {
              throw new FirstSliceError(400,"application_asset_assignment_invalid",`Application asset assignment '${slot}' is invalid.`);
            }
            return [slot, originalName];
          })),
        globalWarningText: originalPatch && input.globalWarningText === undefined ? previousSettings.globalWarningText : normalizeGlobalWarningText(input.globalWarningText),
        globalWarningExpiresAt: originalPatch && input.globalWarningExpiresAt === undefined ? previousSettings.globalWarningExpiresAt : normalizeGlobalWarningExpiration(input.globalWarningExpiresAt),
        updatedAt: now(),
        updatedByAdminUserId: currentSession.adminUser.adminUserId
      };
      const changedCustomTextKeys = [
        ...new Set([
          ...Object.keys(previousSettings.customTexts),
          ...Object.keys(updatedSettings.customTexts)
        ])
      ].filter(
        key =>
          previousSettings.customTexts[key] !== updatedSettings.customTexts[key]
      );
      const changedAssetAssignmentSlots = applicationAssetSlotNames.filter(
        slot =>
          previousSettings.assetAssignments[slot] !==
          updatedSettings.assetAssignments[slot]
      );
      const auditEvent:AdminAuditEvent = {
        adminAuditEventId:idGenerator(),subjectAdminUserId:null,occurredAt:now(),
        eventType: "application_settings_updated",
        actorAdminUserId: currentSession.adminUser.adminUserId,
        summary: `Platform admin '${currentSession.adminUser.username}' updated application settings.`,
        details: {
          previousAppTitle: previousSettings.appTitle,
          nextAppTitle: updatedSettings.appTitle,
          previousThemeName: previousSettings.themeName,
          nextThemeName: updatedSettings.themeName,
          introHtmlChanged:
            previousSettings.introHtml !== updatedSettings.introHtml,
          previousIntroHtmlBytes: Buffer.byteLength(
            previousSettings.introHtml,
            "utf8"
          ),
          nextIntroHtmlBytes: Buffer.byteLength(
            updatedSettings.introHtml,
            "utf8"
          ),
          legalNoticeHtmlChanged:
            previousSettings.legalNoticeHtml !==
            updatedSettings.legalNoticeHtml,
          previousLegalNoticeHtmlBytes: Buffer.byteLength(
            previousSettings.legalNoticeHtml,
            "utf8"
          ),
          nextLegalNoticeHtmlBytes: Buffer.byteLength(
            updatedSettings.legalNoticeHtml,
            "utf8"
          ),
          privacyNoticeChanged:
            previousSettings.privacyNotice !== updatedSettings.privacyNotice,
          previousPrivacyNoticeBytes: Buffer.byteLength(
            previousSettings.privacyNotice,
            "utf8"
          ),
          nextPrivacyNoticeBytes: Buffer.byteLength(
            updatedSettings.privacyNotice,
            "utf8"
          ),
          accessibilityNoticeChanged:
            previousSettings.accessibilityNotice !==
            updatedSettings.accessibilityNotice,
          previousAccessibilityNoticeBytes: Buffer.byteLength(
            previousSettings.accessibilityNotice,
            "utf8"
          ),
          nextAccessibilityNoticeBytes: Buffer.byteLength(
            updatedSettings.accessibilityNotice,
            "utf8"
          ),
          previousCustomLogo:
            previousSettings.mainLogo !== defaultApplicationSettings.mainLogo,
          nextCustomLogo:
            updatedSettings.mainLogo !== defaultApplicationSettings.mainLogo,
          previousCustomTextCount: Object.keys(previousSettings.customTexts).length,
          nextCustomTextCount: Object.keys(updatedSettings.customTexts).length,
          changedCustomTextKeys,
          previousAssetAssignmentCount: Object.keys(
            previousSettings.assetAssignments
          ).length,
          nextAssetAssignmentCount: Object.keys(updatedSettings.assetAssignments)
            .length,
          changedAssetAssignmentSlots,
          previousGlobalWarningText: previousSettings.globalWarningText,
          nextGlobalWarningText: updatedSettings.globalWarningText,
          previousGlobalWarningExpiresAt:
            previousSettings.globalWarningExpiresAt,
          nextGlobalWarningExpiresAt:
            updatedSettings.globalWarningExpiresAt
        }
      };
      return {settings:updatedSettings,auditEvent};
    }, assetAssignmentIds === undefined ? undefined : true);
  };

  const uploadApplicationAsset = async (input: Parameters<ApplicationSettingsPort["uploadApplicationAsset"]>[0]) => {
    const currentSession = await requireActiveAdminSession(
      repository,
      input.sessionToken,
      now()
    );
    requireAdminRole(currentSession.roleAssignments, ["platform_admin"]);
    const normalized = normalizeApplicationAssetInput(input);
    const timestamp = now();
    const candidate: ApplicationAsset = {
      applicationAssetId: `asset:${idGenerator()}`,
      ...normalized, createdAt: timestamp, updatedAt: timestamp
    };
    // Resolve filename identity under the same registry lock as deletion.
    const { applicationAsset, replaced, originalAsset } = await repository.saveApplicationAsset(candidate, true);
    await recordAdminAuditEvent({
      eventType: "application_asset_uploaded",
      actorAdminUserId: currentSession.adminUser.adminUserId,
      summary: `Platform admin '${currentSession.adminUser.username}' ${replaced ? "replaced" : "uploaded"} application asset '${applicationAsset.originalName}'.`,
      details: {
        applicationAssetId: applicationAsset.applicationAssetId,
        originalName: applicationAsset.originalName,
        mediaType: applicationAsset.mediaType,
        byteLength: applicationAsset.byteLength,
        replaced
      }
    });
    return {applicationAsset,originalAsset};
  };

  const applicationSettings: ApplicationSettingsPort = {
    async getApplicationSettings() {
      return (
        (await repository.getApplicationSettings()) ?? {
          ...defaultApplicationSettings
        }
      );
    },
    async listApplicationAssets(input) {
      const currentSession = await requireActiveAdminSession(
        repository,
        input.sessionToken,
        now()
      );
      requireAdminRole(currentSession.roleAssignments, ["platform_admin"]);
      return repository.listApplicationAssets();
    },
    async getOriginalApplicationAssetEditor(input) {
      const currentSession = await requireActiveAdminSession(repository, input.sessionToken, now());
      requireAdminRole(currentSession.roleAssignments, ["platform_admin"]);
      const snapshot = await repository.getOriginalApplicationAssets();
      const applicationSettings = snapshot.settings ?? defaultApplicationSettings;
      const items = snapshot.assets.map(row => row.asset).sort((a, b) =>
        a.originalName.localeCompare(b.originalName));
      const idsByName = new Map(items.map(asset => [asset.originalName, asset.applicationAssetId]));
      const assetAssignmentIds = Object.fromEntries(Object.entries(applicationSettings.assetAssignments).map(([slot, name]) => {
        const assetId = idsByName.get(name);
        if (!assetId) {
          throw new FirstSliceError(409, "original_asset_assignment_unknown", "A saved application asset no longer exists.");
        }
        return [slot, assetId];
      }));
      return { items, applicationSettings, assetAssignmentIds };
    },
    async getApplicationAsset(input) {
      const applicationAssetId = input.applicationAssetId?.trim();
      const originalName = input.originalName;
      const applicationAsset = applicationAssetId
        ? await repository.getApplicationAssetById(applicationAssetId)
        : originalName
          ? await repository.getApplicationAssetByOriginalName(originalName)
          : null;
      if (!applicationAsset) {
        throw new FirstSliceError(
          404,
          "application_asset_not_found",
          "The requested application asset was not found."
        );
      }
      return applicationAsset;
    },
    async uploadApplicationAsset(input) {
      return (await uploadApplicationAsset(input)).applicationAsset;
    },
    async deleteApplicationAsset(input) {
      const currentSession = await requireActiveAdminSession(
        repository,
        input.sessionToken,
        now()
      );
      requireAdminRole(currentSession.roleAssignments, ["platform_admin"]);
      if(input.cascadeAssignments!==undefined&&typeof input.cascadeAssignments!=="boolean")throw new FirstSliceError(
        400,"application_asset_deletion_policy_invalid","cascadeAssignments must be a boolean.");
      const applicationAsset=await repository.mutateApplicationAssetDeletion({
        applicationAssetId:input.applicationAssetId.trim(),cascadeAssignments:input.cascadeAssignments===true,
        auditEvent:{adminAuditEventId:idGenerator(),eventType:"application_asset_deleted",
          actorAdminUserId:currentSession.adminUser.adminUserId,subjectAdminUserId:null,occurredAt:now(),
          summary:"Platform administrator deleted an application asset.",
          details:{applicationAssetId:input.applicationAssetId}}
      });
      if(!applicationAsset)throw new FirstSliceError(404,"application_asset_not_found","The requested application asset was not found.");
      return applicationAsset;
    },
    updateApplicationSettings: input => updateApplicationSettings(input.sessionToken, () => input),
    patchOriginalApplicationSettings: ({sessionToken, assetAssignmentIds, expectedAssetAssignmentIds, ...patch}) =>
      updateApplicationSettings(sessionToken, () => patch, "patch", assetAssignmentIds, expectedAssetAssignmentIds),
    async patchNativeSystemConfig({ token, category, body }) {
      await updateApplicationSettings(token, previous => category === "app"
        ? nativeAppConfigPatch(body, previous, participantAccessTimeZone)
        : { customTexts: body }, "native-patch");
    }
  };

  return { applicationSettings, uploadApplicationAsset };
}
