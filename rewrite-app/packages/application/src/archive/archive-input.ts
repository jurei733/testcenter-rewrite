export const MAX_EXTRACTED_RESOURCE_BYTES = 20 * 1024 * 1024;

export const MAX_EXTRACTED_RESOURCE_TOTAL_BYTES = 50 * 1024 * 1024;

export const normalizeZipEntryPath = (path: string): string => {
  const segments: string[] = [];
  for (const segment of path.replace(/\\/g, "/").split("/")) {
    if (!segment || segment === ".") {
      continue;
    }

    if (segment === "..") {
      if (segments.length === 0) {
        return "";
      }
      segments.pop();
      continue;
    }

    segments.push(segment);
  }

  return segments.join("/");
};

export const isSafeRelativeArchivePath = (
  fileName: string,
  allowDirectory: boolean
): boolean => {
  const pathSegments = fileName.split("/");
  const normalizedPath = normalizeZipEntryPath(fileName);
  return (
    Boolean(normalizedPath) &&
    normalizedPath.length <= 512 &&
    !fileName.includes("\\") &&
    !/[\u0000-\u001F\u007F]/.test(fileName) &&
    !fileName.startsWith("/") &&
    !/^[a-z]:\//i.test(fileName) &&
    !/^[a-z][a-z0-9+.-]*:/i.test(fileName) &&
    !pathSegments.some(segment => segment === "..") &&
    (allowDirectory || !fileName.endsWith("/"))
  );
};
