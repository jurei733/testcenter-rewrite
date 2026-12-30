import type { XmlValidationWithMetadata } from "../validation-input.js";
import { createElementChecks } from "../element-checks.js";
import { bookletFeatures } from "./checks.js";
import { validateStructure } from "./structure.js";
import { validateStates } from "./states.js";
import { validateUnits } from "./units.js";

export function validateBookletDocument(input: XmlValidationWithMetadata): void {
  const features = bookletFeatures(input.schemaLocation);
  const checks = createElementChecks("booklet", input.sourceFileName, input.diagnostics);
  const units = validateStructure(input, features, checks);
  const states = validateStates(input.root, checks);
  validateUnits(input.root, units, states, features, checks);
}
