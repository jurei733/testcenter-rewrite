import type { ImportParticipantRosterResponse } from "@testcenter-rewrite-app/contracts";
import { mapOriginalTestcenterOperationalLoginToAdminRole } from "@testcenter-rewrite-app/contracts/participant-roster";
import type { RecordCollectionItem } from "./record-collection";
import { parseJsonDocument } from "./rewrite-app-shell.readers";
import type { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";

export function operationalLoginCandidateItems(runtime: RewriteAppUiStateService["runtime"]): RecordCollectionItem[] {
  const payload = parseJsonDocument<{
    items: ImportParticipantRosterResponse["operationalLoginCandidates"];
  }>(runtime.operationalLoginCandidatesView);
  return Array.isArray(payload?.items)
    ? payload.items.map(candidate => {
        const roleDraft =
          mapOriginalTestcenterOperationalLoginToAdminRole(candidate);
        return {
          headline: candidate.loginKey,
          subline: roleDraft
            ? `Ready to prepare a ${roleDraft.role} account draft`
            : "No non-escalating account mapping is available yet",
          badges: [
            candidate.loginMode,
            candidate.groupLabel?.trim() ?? candidate.groupKey ?? "group missing",
            candidate.passwordRequired ? "password protected" : "passwordless",
            ...(candidate.unresolvedProfileIds.length > 0
              ? ["profile reference missing"]
              : [])
          ],
          rows: [
            { label: "Original Mode", value: candidate.loginMode },
            {
              label: "Original Group",
              value: candidate.groupLabel?.trim() ?? candidate.groupKey ?? "none"
            },
            {
              label: "Profiles",
              value:
                candidate.monitorProfiles.length > 0
                  ? candidate.monitorProfiles
                      .map(
                        profile =>
                          `${profile.label || profile.profileId} (${profile.profileId})`
                      )
                      .join(" | ")
                  : candidate.profileIds.length > 0
                    ? candidate.profileIds.join(" | ")
                  : "none"
            },
            {
              label: "Profile Views",
              value:
                candidate.monitorProfiles.length > 0
                  ? candidate.monitorProfiles
                      .map(profile => {
                        const settings = profile.settings;
                        return `${profile.profileId}: ${settings.view} view; block ${settings.blockColumn}; unit ${settings.unitColumn}; group ${settings.groupColumn}; booklet ${settings.bookletColumn}; auto-next ${settings.autoselectNextBlock}`;
                      })
                      .join(" | ")
                  : "none"
            },
            {
              label: "Profile Filters",
              value:
                candidate.monitorProfiles.flatMap(profile =>
                  profile.filters.map(
                    filter => {
                      const value = Array.isArray(filter.value)
                        ? filter.value.join(", ")
                        : filter.value;
                      return `${profile.profileId}: ${filter.label || filter.target} ${filter.not ? "not " : ""}${filter.type} ${value}`;
                    }
                  )
                ).join(" | ") || "none"
            },
            {
              label: "Missing Profile Definitions",
              value:
                candidate.unresolvedProfileIds.length > 0
                  ? candidate.unresolvedProfileIds.join(" | ")
                  : "none"
            },
            {
              label: "Valid From",
              value: candidate.validFrom ?? "immediately"
            },
            { label: "Valid To", value: candidate.validTo ?? "unlimited" },
            {
              label: "Valid For",
              value: candidate.validForMinutes
                ? `${candidate.validForMinutes} minute(s)`
                : "unlimited"
            },
            {
              label: "Custom Texts",
              value: `${Object.keys(candidate.customTexts).length} imported override(s)`
            },
            {
              label: "Test Booklet List",
              value: candidate.monitorBookletVisibility
            },
            {
              label: "Migration Decision",
              value: roleDraft
                ? `Create a ${roleDraft.role} account with a newly assigned password; the source password remains unavailable.`
                : "No safe account mapping is available for this operational login."
            }
          ],
          ...(roleDraft
            ? {
                actionLabel:
                  roleDraft.role === "system_check"
                    ? "Prepare System Check Account"
                    : "Prepare Monitor Account",
                actionPayload: {
                  operationalLoginMigration: "prepareOperationalAccount",
                  username: candidate.loginKey,
                  role: roleDraft.role,
                  groupKey: roleDraft.groupKey ?? "",
                  monitorProfilesJson: JSON.stringify(candidate.monitorProfiles),
                  monitorBookletVisibility:
                    candidate.monitorBookletVisibility,
                  customTextsJson: JSON.stringify(candidate.customTexts),
                  validFrom: candidate.validFrom ?? "",
                  validTo: candidate.validTo ?? "",
                  validForMinutes: candidate.validForMinutes
                    ? String(candidate.validForMinutes)
                    : ""
                }
              }
            : {})
        };
      })
    : [];
}
