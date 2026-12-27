import type { ContentReleaseRuntimeSnapshot } from "@testcenter-rewrite-app/domain";
import { normalizeZipEntryPath } from "./archive-input.js";
import type { XmlSchemaProfile } from "../original-xml-schema.js";
import { collectXmlBookletUnitContentPathCandidates } from "../xml/xml-booklet-entries.js";
import { normalizeParsedXmlContentStructure } from "../xml/xml-content.js";
import { collectXmlManifestResourceContentPathCandidates } from "../xml/xml-manifest-items.js";
import { collectXmlManifestResources } from "../xml/xml-manifest-resources.js";
import { readZipEntryText } from "./zip-entry.js";
import type { ZipManifestExtractionResult } from "./zip-manifest.js";
import { findZipEntryByPath, resolveZipResourcePathCandidates } from "./zip-unit-content.js";
import type { ZipResourcePathCandidate } from "./zip-unit-content.js";
import { findXmlManifestResource } from "./zip-unit-references.js";
import { hydrateZipUnitEntry, parseStandaloneZipUnitEntry } from "./zip-unit.js";

export const normalizeParsedZipXmlContentStructure = (
  manifestExtraction: Extract<ZipManifestExtractionResult, { status: "found" }>,
  profile: XmlSchemaProfile
): ContentReleaseRuntimeSnapshot | null => {
  const manifestResources = collectXmlManifestResources(
    manifestExtraction.manifestText
  );
  const playerEntriesByKey = new Map<
    string,
    NonNullable<ContentReleaseRuntimeSnapshot["playerEntries"]>[number]
  >();
  const bookletUnitContentPathCandidatesByUnitKey = new Map<
    string,
    ZipResourcePathCandidate[]
  >();
  const addBookletUnitContentPathCandidates = (
    baseFileName: string,
    candidatesByUnitKey: Map<string, string[]>
  ): void => {
    for (const [unitKey, resourcePaths] of candidatesByUnitKey) {
      const existingCandidates =
        bookletUnitContentPathCandidatesByUnitKey.get(unitKey) ?? [];
      bookletUnitContentPathCandidatesByUnitKey.set(unitKey, [
        ...existingCandidates,
        ...resourcePaths.map(resourcePath => ({ baseFileName, resourcePath }))
      ]);
    }
  };

  let runtimeSnapshot = normalizeParsedXmlContentStructure(
    manifestExtraction.manifestText,
    profile
  );
  const visitedReferencedEntryPaths = new Set<string>();
  const referencedRuntimeSnapshots = [...manifestResources.values()].flatMap(resource => {
    const referencedEntry = findZipEntryByPath(
      manifestExtraction.entries,
      resolveZipResourcePathCandidates(
        manifestExtraction.manifestFileName,
        resource.key
      )
    );
    if (!referencedEntry) {
      return [];
    }
    const normalizedReferencedEntryPath = normalizeZipEntryPath(
      referencedEntry.fileName
    ).toLowerCase();
    if (visitedReferencedEntryPaths.has(normalizedReferencedEntryPath)) {
      return [];
    }
    visitedReferencedEntryPaths.add(normalizedReferencedEntryPath);

    const sourceDocument = readZipEntryText(
      manifestExtraction.zipBuffer,
      referencedEntry
    );
    if (!sourceDocument) {
      return [];
    }

    addBookletUnitContentPathCandidates(
      referencedEntry.fileName,
      collectXmlBookletUnitContentPathCandidates(sourceDocument)
    );

    const referencedSnapshot = normalizeParsedXmlContentStructure(sourceDocument, profile);
    return referencedSnapshot ? [referencedSnapshot] : [];
  });
  const referencedBookletEntries = referencedRuntimeSnapshots.flatMap(
    snapshot => snapshot.bookletEntries
  );
  const referencedSystemCheckEntries = referencedRuntimeSnapshots.flatMap(
    snapshot => snapshot.systemCheckEntries ?? []
  );
  // These entries already are normalized runtime structures. Normalizing them
  // as source entries again would discard compiled booklet policies.
  const referencedRuntimeSnapshot: ContentReleaseRuntimeSnapshot | null =
    referencedBookletEntries.length > 0 || referencedSystemCheckEntries.length > 0
      ? {
          bookletEntries: referencedBookletEntries,
          ...(referencedSystemCheckEntries.length > 0
            ? { systemCheckEntries: referencedSystemCheckEntries }
            : {})
        }
      : null;

  if (referencedRuntimeSnapshot) {
    runtimeSnapshot = {
      bookletEntries:
        referencedRuntimeSnapshot.bookletEntries.length > 0
          ? referencedRuntimeSnapshot.bookletEntries
          : runtimeSnapshot?.bookletEntries ?? [],
      ...(referencedRuntimeSnapshot.systemCheckEntries?.length
        ? {
            systemCheckEntries: referencedRuntimeSnapshot.systemCheckEntries
          }
        : runtimeSnapshot?.systemCheckEntries?.length
          ? { systemCheckEntries: runtimeSnapshot.systemCheckEntries }
          : {})
    };
  }

  if (!runtimeSnapshot) {
    runtimeSnapshot = referencedRuntimeSnapshot;
    if (!runtimeSnapshot) {
      return null;
    }
  }
  const contentPathCandidatesByResourceKey =
    collectXmlManifestResourceContentPathCandidates(
      manifestExtraction.manifestText
    );

  return {
    bookletEntries: runtimeSnapshot.bookletEntries.map(bookletEntry => ({
      ...bookletEntry,
      unitEntries: bookletEntry.unitEntries.map(unitEntry => {
        const manifestResourcePathCandidates = (
          contentPathCandidatesByResourceKey.get(unitEntry.unitKey) ?? []
        ).map(resourcePath => ({
          baseFileName: manifestExtraction.manifestFileName,
          resourcePath
        }));
        const bookletResourcePathCandidates =
          bookletUnitContentPathCandidatesByUnitKey.get(unitEntry.unitKey) ??
          [];
        const resourcePathCandidates: ZipResourcePathCandidate[] = [
          ...manifestResourcePathCandidates,
          ...bookletResourcePathCandidates,
          {
            baseFileName: manifestExtraction.manifestFileName,
            resourcePath: unitEntry.unitKey
          }
        ];
        const referencedEntry = findZipEntryByPath(
          manifestExtraction.entries,
          resourcePathCandidates.flatMap(candidate => {
            const manifestResource = findXmlManifestResource(
              manifestResources,
              candidate.resourcePath
            );
            return [
              ...resolveZipResourcePathCandidates(
                candidate.baseFileName,
                candidate.resourcePath
              ),
              ...(manifestResource
                ? resolveZipResourcePathCandidates(
                    manifestExtraction.manifestFileName,
                    manifestResource.key
                  )
                : [])
            ];
          })
        );
        if (!referencedEntry) {
          return unitEntry;
        }

        const sourceDocument = readZipEntryText(
          manifestExtraction.zipBuffer,
          referencedEntry
        );
        if (!sourceDocument) {
          return unitEntry;
        }

        return hydrateZipUnitEntry({
          unitEntry,
          sourceDocument,
          referencedEntry,
          manifestExtraction,
          manifestResources,
          playerEntriesByKey
        });
      })
    })),
    ...(runtimeSnapshot.systemCheckEntries?.length
      ? {
          systemCheckEntries: runtimeSnapshot.systemCheckEntries.map(
            systemCheck => {
              if (!systemCheck.unitKey) {
                return systemCheck;
              }
              const unitResource = findXmlManifestResource(
                manifestResources,
                systemCheck.unitKey
              );
              const referencedEntry = unitResource
                ? findZipEntryByPath(
                    manifestExtraction.entries,
                    resolveZipResourcePathCandidates(
                      manifestExtraction.manifestFileName,
                      unitResource.key
                    )
                  )
                : null;
              if (!referencedEntry) {
                return systemCheck;
              }
              const sourceDocument = readZipEntryText(
                manifestExtraction.zipBuffer,
                referencedEntry
              );
              const unitEntry = sourceDocument
                ? parseStandaloneZipUnitEntry(sourceDocument)
                : null;
              if (!sourceDocument || !unitEntry) {
                return systemCheck;
              }
              return {
                ...systemCheck,
                unitEntry: hydrateZipUnitEntry({
                  unitEntry,
                  sourceDocument,
                  referencedEntry,
                  manifestExtraction,
                  manifestResources,
                  playerEntriesByKey
                })
              };
            }
          )
        }
      : {}),
    ...(playerEntriesByKey.size > 0
      ? { playerEntries: [...playerEntriesByKey.values()] }
      : {})
  };
};
