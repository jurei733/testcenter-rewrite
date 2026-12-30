import type { XmlValidationInput } from "../validation-input.js";
import { xmlChildrenNamed } from "../elements.js";
import { validateUniqueTestcenterXmlValues } from "../unique-values.js";
import { createRosterChecks } from "./checks.js";
import { validateGroups, type NormalizeAccessBoundary } from "./groups.js";
import { validateLogin } from "./logins.js";
import { validateMonitorProfiles } from "./monitor-profiles.js";
import { rosterFeatures } from "./schema.js";
import { validateCustomTexts, validateRosterStructure } from "./structure.js";

export function validateTesttakersDocument(
  { root, sourceFileName, schemaLocation, diagnostics }: XmlValidationInput,
  normalizeAccessBoundary: NormalizeAccessBoundary
): void {
  const features = rosterFeatures(schemaLocation);
  const checks = createRosterChecks(sourceFileName, diagnostics, features);
  const { customTextContainers, profileContainers } = validateRosterStructure(root, checks, features);
  const groups = xmlChildrenNamed(root, "Group");
  const customTexts = validateCustomTexts(customTextContainers, checks, features);
  const monitorProfileIds = validateMonitorProfiles(profileContainers, checks, features);

  // Group checks precede all login checks, including references in earlier groups.
  const logins = validateGroups(groups, customTexts, normalizeAccessBoundary, checks, features);
  for (const login of logins) {
    validateLogin(login, monitorProfileIds, checks, features);
  }
  diagnostics.push(
    ...validateUniqueTestcenterXmlValues(
      groups.map(group => ({
        value: group.getAttribute("id")?.trim() ?? "",
        label: "group id"
      })),
      "testcenter_xml_group_id_duplicate",
      sourceFileName
    ),
    ...validateUniqueTestcenterXmlValues(
      logins.map(login => ({
        value: login.getAttribute("name")?.trim() ?? "",
        label: "login name"
      })),
      "testcenter_xml_login_name_duplicate",
      sourceFileName
    )
  );
}
