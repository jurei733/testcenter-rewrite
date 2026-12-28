export type VeronaPlayerMetadataValidation =
  | { status: "missing" }
  | { status: "invalid"; reason: string }
  | {
      status: "unsupported";
      metadataVersion: string;
      reason: string;
    }
  | {
      status: "valid";
      id: string;
      version: string;
      specVersion: string;
      metadataVersion: string;
      compatibilityWarnings?: string[];
    };

export const veronaMetadataIdentifierPattern = /^[A-Za-z][A-Za-z0-9_-]*$/;

export const veronaMetadataSemverPattern =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

export const veronaMetadataMajorMinorPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export const asVeronaMetadataRecord = (
  value: unknown
): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

export const findUnexpectedVeronaMetadataProperty = (
  value: Record<string, unknown>,
  allowedProperties: ReadonlySet<string>
): string | null =>
  Object.keys(value).find(property => !allowedProperties.has(property)) ?? null;

export const validateVeronaLanguageTaggedStrings = (
  value: unknown,
  fieldName: string,
  strict: boolean
): string | null => {
  if (!Array.isArray(value) || value.length === 0) {
    return `player metadata field '${fieldName}' must be a non-empty language-tagged array`;
  }
  for (const [index, entry] of value.entries()) {
    const item = asVeronaMetadataRecord(entry);
    if (!item) {
      return `player metadata field '${fieldName}[${index}]' must be an object`;
    }
    if (strict) {
      const unexpectedProperty = findUnexpectedVeronaMetadataProperty(
        item,
        new Set(["lang", "value"])
      );
      if (unexpectedProperty) {
        return `player metadata field '${fieldName}[${index}]' contains unsupported property '${unexpectedProperty}'`;
      }
    }
    if (typeof item.value !== "string" || item.value.length === 0) {
      return `player metadata field '${fieldName}[${index}].value' must be a non-empty string`;
    }
    if (
      (strict || item.lang !== undefined) &&
      (typeof item.lang !== "string" || !/^[a-z]{2}$/.test(item.lang))
    ) {
      return `player metadata field '${fieldName}[${index}].lang' must be a two-letter lowercase language code`;
    }
  }
  return null;
};

export const isVeronaMetadataUri = (value: unknown): value is string => {
  if (typeof value !== "string" || value.length === 0) {
    return false;
  }
  try {
    return Boolean(new URL(value).protocol);
  } catch {
    return false;
  }
};

export const validateVeronaMetadataMaintainer = (
  value: unknown,
  strict: boolean
): string | null => {
  if (value === undefined) {
    return null;
  }
  const maintainer = asVeronaMetadataRecord(value);
  if (!maintainer) {
    return "player metadata field 'maintainer' must be an object";
  }
  if (strict) {
    const unexpectedProperty = findUnexpectedVeronaMetadataProperty(
      maintainer,
      new Set(["name", "url", "email"])
    );
    if (unexpectedProperty) {
      return `player metadata field 'maintainer' contains unsupported property '${unexpectedProperty}'`;
    }
  }
  if (maintainer.name !== undefined) {
    const nameError = validateVeronaLanguageTaggedStrings(
      maintainer.name,
      "maintainer.name",
      strict
    );
    if (nameError) {
      return nameError;
    }
  }
  if (maintainer.url !== undefined && !isVeronaMetadataUri(maintainer.url)) {
    return "player metadata field 'maintainer.url' must be an absolute URI";
  }
  if (
    maintainer.email !== undefined &&
    (typeof maintainer.email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(maintainer.email))
  ) {
    return "player metadata field 'maintainer.email' must be an email address";
  }
  return null;
};

export const validateVeronaMetadataCode = (
  value: unknown,
  strict: boolean
): string | null => {
  if (value === undefined) {
    return null;
  }
  const code = asVeronaMetadataRecord(value);
  if (!code) {
    return "player metadata field 'code' must be an object";
  }
  const codeProperties = [
    "repositoryType",
    "repositoryUrl",
    "licenseType",
    "licenseUrl"
  ];
  if (strict) {
    const unexpectedProperty = findUnexpectedVeronaMetadataProperty(
      code,
      new Set(codeProperties)
    );
    if (unexpectedProperty) {
      return `player metadata field 'code' contains unsupported property '${unexpectedProperty}'`;
    }
  }
  for (const property of ["repositoryType", "licenseType"] as const) {
    if (code[property] !== undefined && typeof code[property] !== "string") {
      return `player metadata field 'code.${property}' must be a string`;
    }
  }
  for (const property of ["repositoryUrl", "licenseUrl"] as const) {
    if (code[property] !== undefined && !isVeronaMetadataUri(code[property])) {
      return `player metadata field 'code.${property}' must be an absolute URI`;
    }
  }
  return null;
};

export const validateVeronaMetadataDependencies = (
  value: unknown,
  metadataMajor: number
): string | null => {
  if (value === undefined) {
    return null;
  }
  if (!Array.isArray(value)) {
    return "player metadata field 'dependencies' must be an array";
  }
  if (metadataMajor === 1 && value.length === 0) {
    return "player metadata field 'dependencies' must not be empty for metadataVersion 1.x";
  }
  for (const [index, entry] of value.entries()) {
    const dependency = asVeronaMetadataRecord(entry);
    if (!dependency) {
      return `player metadata field 'dependencies[${index}]' must be an object`;
    }
    if (metadataMajor === 3) {
      const unexpectedProperty = findUnexpectedVeronaMetadataProperty(
        dependency,
        new Set(["id", "description", "type", "required"])
      );
      if (unexpectedProperty) {
        return `player metadata field 'dependencies[${index}]' contains unsupported property '${unexpectedProperty}'`;
      }
    }
    if (typeof dependency.id !== "string") {
      return `player metadata field 'dependencies[${index}].id' must be a string`;
    }
    if (
      metadataMajor === 1 &&
      !veronaMetadataIdentifierPattern.test(dependency.id)
    ) {
      return `player metadata field 'dependencies[${index}].id' must be a Verona identifier for metadataVersion 1.x`;
    }
    if (
      dependency.description !== undefined &&
      typeof dependency.description !== "string"
    ) {
      return `player metadata field 'dependencies[${index}].description' must be a string`;
    }
    if (metadataMajor >= 2) {
      const supportedTypes =
        metadataMajor === 3
          ? new Set(["FILE", "WIDGET", "SERVICE"])
          : new Set(["file", "service"]);
      if (
        typeof dependency.type !== "string" ||
        !supportedTypes.has(dependency.type)
      ) {
        return `player metadata field 'dependencies[${index}].type' must use a supported dependency type`;
      }
    }
    if (
      (metadataMajor < 3 && typeof dependency.required !== "boolean") ||
      (metadataMajor === 3 &&
        dependency.required !== undefined &&
        typeof dependency.required !== "boolean")
    ) {
      return `player metadata field 'dependencies[${index}].required' must be boolean${metadataMajor === 3 ? " when provided" : ""}`;
    }
  }
  return null;
};
