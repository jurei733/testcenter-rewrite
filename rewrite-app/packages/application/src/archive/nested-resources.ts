import type { ContentReleaseRuntimeSnapshot, ImportJobDiagnostic } from "@testcenter-rewrite-app/domain";
import {
  MAX_EXTRACTED_RESOURCE_BYTES,
  MAX_EXTRACTED_RESOURCE_TOTAL_BYTES,
  isSafeRelativeArchivePath,
  normalizeZipEntryPath
} from "./archive-input.js";
import { createImportDiagnostic } from "../import-diagnostic.js";
import { readZipEntries } from "./zip-directory.js";
import { readZipEntryBuffer } from "./zip-entry.js";
import type { ZipManifestExtractionResult } from "./zip-manifest.js";
import { findZipEndOfCentralDirectoryOffset } from "./zip64.js";

const resourceMediaTypeForPath = (resourcePath: string): string => {
  const extension = resourcePath.toLowerCase().split(".").at(-1) ?? "";
  return (
    {
      css: "text/css; charset=utf-8",
      gif: "image/gif",
      htm: "text/html; charset=utf-8",
      html: "text/html; charset=utf-8",
      jpeg: "image/jpeg",
      jpg: "image/jpeg",
      js: "text/javascript; charset=utf-8",
      json: "application/json; charset=utf-8",
      mp3: "audio/mpeg",
      mp4: "video/mp4",
      pdf: "application/pdf",
      png: "image/png",
      svg: "image/svg+xml",
      text: "text/plain; charset=utf-8",
      txt: "text/plain; charset=utf-8",
      webm: "video/webm",
      xml: "application/xml; charset=utf-8"
    }[extension] ?? "application/octet-stream"
  );
};

export const extractNestedResourcePackages = (
  manifestExtraction: Extract<ZipManifestExtractionResult, { status: "found" }>
): {
  resourceEntries: NonNullable<ContentReleaseRuntimeSnapshot["resourceEntries"]>;
  diagnostics: ImportJobDiagnostic[];
} => {
  const resourceEntries: NonNullable<
    ContentReleaseRuntimeSnapshot["resourceEntries"]
  > = [];
  const diagnostics: ImportJobDiagnostic[] = [];
  const seenPaths = new Set<string>();
  let extractedBytes = 0;

  for (const packageEntry of manifestExtraction.entries.filter(entry =>
    entry.fileName.toLowerCase().endsWith(".itcr.zip")
  )) {
    const packageBuffer = readZipEntryBuffer(
      manifestExtraction.zipBuffer,
      packageEntry,
      MAX_EXTRACTED_RESOURCE_TOTAL_BYTES
    );
    if (!packageBuffer || findZipEndOfCentralDirectoryOffset(packageBuffer) < 0) {
      diagnostics.push(
        createImportDiagnostic(
          "source_document_resource_package_invalid",
          `Resource package ZIP entry '${packageEntry.fileName}' could not be read.`
        )
      );
      continue;
    }

    const normalizedPackagePath = normalizeZipEntryPath(packageEntry.fileName);
    const packageFileName = normalizedPackagePath.split("/").at(-1) ?? "";
    const packageKey = packageFileName.slice(0, -".itcr.zip".length);
    const nestedZipEntries = readZipEntries(packageBuffer);
    if (!nestedZipEntries) {
      diagnostics.push(
        createImportDiagnostic(
          "source_document_resource_package_invalid",
          `Resource package ZIP entry '${packageEntry.fileName}' contains an invalid central directory.`
        )
      );
      continue;
    }
    const nestedEntries = nestedZipEntries.filter(
      entry => !entry.fileName.endsWith("/")
    );
    for (const nestedEntry of nestedEntries) {
      if (!isSafeRelativeArchivePath(nestedEntry.fileName, false)) {
        diagnostics.push(
          createImportDiagnostic(
            "source_document_resource_path_invalid",
            `Resource package '${packageEntry.fileName}' contains an unsafe or duplicate entry '${nestedEntry.fileName}'.`
          )
        );
        continue;
      }
      const nestedPath = normalizeZipEntryPath(nestedEntry.fileName);
      const resourcePath = normalizeZipEntryPath(`${packageKey}/${nestedPath}`);
      const normalizedLookupPath = resourcePath.toLowerCase();
      if (!nestedPath || !resourcePath || seenPaths.has(normalizedLookupPath)) {
        diagnostics.push(
          createImportDiagnostic(
            "source_document_resource_path_invalid",
            `Resource package '${packageEntry.fileName}' contains an unsafe or duplicate entry '${nestedEntry.fileName}'.`
          )
        );
        continue;
      }

      const data = readZipEntryBuffer(
        packageBuffer,
        nestedEntry,
        MAX_EXTRACTED_RESOURCE_BYTES
      );
      if (
        !data ||
        extractedBytes + data.length > MAX_EXTRACTED_RESOURCE_TOTAL_BYTES
      ) {
        diagnostics.push(
          createImportDiagnostic(
            "source_document_resource_entry_oversized",
            `Resource package entry '${resourcePath}' exceeds the bounded extraction limit.`
          )
        );
        continue;
      }

      extractedBytes += data.length;
      seenPaths.add(normalizedLookupPath);
      resourceEntries.push({
        resourcePath,
        mediaType: resourceMediaTypeForPath(resourcePath),
        dataBase64: data.toString("base64")
      });
    }
  }

  return { resourceEntries, diagnostics };
};
