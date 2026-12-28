import type { ContentReleaseRuntimeSnapshot } from "@testcenter-rewrite-app/domain";
import { normalizeContentStructure } from "../source/content-structure.js";
import type { XmlSchemaProfile } from "../original-xml-schema.js";
import { parseSystemCheckSourceDocument } from "../source/system-check-document.js";
import { collectXmlBookletDetails } from "./xml-booklet-details.js";
import { collectXmlBookletEntries, maskXmlNonElementSections } from "./xml-booklet-entries.js";
import {
  collectXmlOrganizationBookletEntries,
  collectXmlResourceDependencyBookletEntries
} from "./xml-manifest-items.js";

export const normalizeParsedXmlContentStructure = (
  sourceDocument: string,
  profile: XmlSchemaProfile
): ContentReleaseRuntimeSnapshot | null => {
  const systemCheckEntries = parseSystemCheckSourceDocument(sourceDocument);
  if (systemCheckEntries.length > 0) {
    return normalizeContentStructure(
      { bookletEntries: [], systemCheckEntries },
      true
    );
  }
  const matchableDocument = maskXmlNonElementSections(sourceDocument);
  const bookletDetails = collectXmlBookletDetails(sourceDocument, profile);
  const explicitBookletEntries = collectXmlBookletEntries(
    sourceDocument,
    matchableDocument,
    "booklet|testlet",
    bookletDetails
  );
  const assessmentTestBookletEntries = collectXmlBookletEntries(
    sourceDocument,
    matchableDocument,
    "assessmentTest|assessment-test",
    bookletDetails
  );

  if (explicitBookletEntries.length > 0) {
    return normalizeContentStructure(
      {
        bookletEntries: [
          ...explicitBookletEntries,
          ...assessmentTestBookletEntries
        ]
      },
      true
    );
  }

  const sectionBookletEntries = collectXmlBookletEntries(
    sourceDocument,
    matchableDocument,
    "assessmentSection|assessment-section|section",
    bookletDetails
  );

  if (sectionBookletEntries.length > 0) {
    return normalizeContentStructure(
      { bookletEntries: sectionBookletEntries },
      true
    );
  }

  if (assessmentTestBookletEntries.length > 0) {
    return normalizeContentStructure(
      { bookletEntries: assessmentTestBookletEntries },
      true
    );
  }

  const organizationBookletEntries =
    collectXmlOrganizationBookletEntries(sourceDocument);
  if (organizationBookletEntries.length > 0) {
    return normalizeContentStructure(
      { bookletEntries: organizationBookletEntries },
      true
    );
  }

  const dependencyBookletEntries =
    collectXmlResourceDependencyBookletEntries(sourceDocument);
  if (dependencyBookletEntries.length > 0) {
    return normalizeContentStructure(
      { bookletEntries: dependencyBookletEntries },
      true
    );
  }

  return normalizeContentStructure(
    {
      bookletEntries: collectXmlBookletEntries(sourceDocument, matchableDocument, "test", bookletDetails)
    },
    true
  );
};
