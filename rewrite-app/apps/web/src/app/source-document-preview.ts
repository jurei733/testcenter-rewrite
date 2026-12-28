import type { RecordCollectionItem } from "./record-collection";

export function createSourceDocumentPreviewItems(input: {
  fileName: string;
  mediaType: string;
  sourceDocument: string | null | undefined;
  status: string;
  bookletCount: number | null;
  selected: boolean;
}): RecordCollectionItem[] {
  const sourceDocument = input.sourceDocument?.trim();
  if (!sourceDocument) {
    return [];
  }

  const isZipSourceDocument = isZipSource(
    input.mediaType,
    sourceDocument
  );
  const normalizedPreview = sourceDocument.replace(/\s+/g, " ").trim();
  const preview =
    isZipSourceDocument
      ? "Base64 ZIP package payload staged for server-side manifest extraction."
      : normalizedPreview.length > 180
      ? `${normalizedPreview.slice(0, 177)}...`
      : normalizedPreview;
  const lineCount = sourceDocument.split(/\r?\n/).length;
  const documentKind = inferSourceDocumentKind(
    input.mediaType,
    sourceDocument
  );
  const bookletBadge =
    input.bookletCount == null
      ? "unknown booklet count"
      : `${input.bookletCount} inferred booklet(s)`;

  return [
    {
      headline: input.fileName.trim() || "unnamed-source-document",
      subline: documentKind,
      badges: [
        `${sourceDocument.length} chars`,
        `${lineCount} line(s)`,
        bookletBadge
      ],
      rows: [
        {
          label: "Media Type",
          value: input.mediaType.trim() || "unknown"
        },
        {
          label: "Status",
          value: input.status
        },
        {
          label: "Preview",
          value: preview
        }
      ],
      selected: input.selected
    }
  ];
}

function inferSourceDocumentKind(mediaType: string, sourceDocument: string): string {
  const normalizedMediaType = mediaType.toLowerCase();
  if (isZipSource(mediaType, sourceDocument)) {
    return "ZIP package source document";
  }
  if (normalizedMediaType.includes("json") || sourceDocument.trim().startsWith("{")) {
    return "JSON source document";
  }
  if (normalizedMediaType.includes("xml") || sourceDocument.trim().startsWith("<")) {
    return "XML source document";
  }
  return "Text source document";
}

function isZipSource(mediaType: string, sourceDocument: string): boolean {
  const normalizedMediaType = mediaType.toLowerCase();
  const trimmedDocument = sourceDocument.trim();
  return (
    normalizedMediaType.includes("zip") ||
    trimmedDocument.startsWith("data:application/zip;base64,") ||
    trimmedDocument.startsWith("data:application/x-zip-compressed;base64,")
  );
}

export function estimateSourceDocumentBookletCount(
  mediaType: string,
  sourceDocument: string
): number | null {
  const trimmedDocument = sourceDocument.trim();
  if (!trimmedDocument) {
    return null;
  }
  if (isZipSource(mediaType, sourceDocument)) {
    return null;
  }

  const normalizedMediaType = mediaType.toLowerCase();
  if (normalizedMediaType.includes("xml") || trimmedDocument.startsWith("<")) {
    const primaryBookletCount = Array.from(
      trimmedDocument.matchAll(
        /<(?:[a-zA-Z_][\w.-]*:)?(?:booklet|assessmentTest|assessment-test)\b/gi
      )
    ).length;
    if (primaryBookletCount > 0) {
      return primaryBookletCount;
    }
    const testletCount = Array.from(
      trimmedDocument.matchAll(
        /<(?:[a-zA-Z_][\w.-]*:)?testlet\b/gi
      )
    ).length;
    if (testletCount > 0) {
      return testletCount;
    }
    return Array.from(
      trimmedDocument.matchAll(/<(?:[a-zA-Z_][\w.-]*:)?test\b/gi)
    ).length;
  }

  if (normalizedMediaType.includes("json") || trimmedDocument.startsWith("{")) {
    try {
      return countJsonBookletHints(JSON.parse(trimmedDocument));
    } catch {
      return null;
    }
  }

  return null;
}

function countJsonBookletHints(value: unknown, depth = 0): number {
  if (depth > 8 || value == null || typeof value !== "object") {
    return 0;
  }

  if (Array.isArray(value)) {
    return value.reduce(
      (total, item) => total + countJsonBookletHints(item, depth + 1),
      0
    );
  }

  const objectValue = value as Record<string, unknown>;
  const directBookletKeys = [
    "bookletEntries",
    "booklets",
    "testlets",
    "assessmentTests",
    "assessment-tests"
  ];
  const directCount = directBookletKeys.reduce((total, key) => {
    const candidate = objectValue[key];
    if (Array.isArray(candidate)) {
      return total + candidate.length;
    }
    return candidate && typeof candidate === "object" ? total + 1 : total;
  }, 0);

  if (directCount > 0) {
    return directCount;
  }

  const nestedContainerKeys = [
    "contentStructure",
    "manifest",
    "assessment",
    "assessments",
    "testcenter",
    "packageManifest",
    "contentPackage",
    "package",
    "packages",
    "tests",
    "test",
    "testSuites",
    "testSuite"
  ];
  return nestedContainerKeys.reduce(
    (total, key) =>
      total + countJsonBookletHints(objectValue[key], depth + 1),
    0
  );
}
