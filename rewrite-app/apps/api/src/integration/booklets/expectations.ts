import { readFileSync } from "node:fs";
import { resolve } from "node:path";

type BookletExpectation = {
  fixture: string;
  sourcePath: string;
  sourceCommit?: string;
  sha256?: string;
  bookletKey: string;
  displayLabel: string;
  unitKeys: string[];
  unitShortLabels?: string[];
  topLevelTestletCount?: number;
  stateKeys?: string[];
  showRules?: Array<[string, string, string]>;
  testletTimeMax?: Array<[string, number, string]>;
  testletRestrictions?: Array<{
    testletKey: string;
    codeToEnter?: string;
    timeMax?: [number, string];
    denyNavigation?: [string, string];
    lockAfterLeaving?: [boolean, string];
  }>;
  policy?: {
    logPolicy?: string;
    pagingMode?: string;
    pageLabel?: string;
    pageControlsHidden?: boolean;
    headerHidden?: boolean;
    headerContent?: string;
    unitMenuEnabled?: boolean;
    unitControls?: string;
    unitLabel?: string;
    unitListEnabled?: boolean;
    backwardButton?: string;
    forwardButton?: string;
    playerEnd?: string;
    requirePresentationComplete?: string;
    requireResponseComplete?: string;
    restoreCurrentPageOnReturn?: boolean;
    lockOnTermination?: boolean;
    unitTitle?: boolean;
    fullscreenPrompt?: boolean;
    fullscreenButton?: boolean;
    reloadButton?: boolean;
    silentMode?: boolean;
    showTimeLeft?: boolean;
    warningMinutes?: number[];
    unitResponsesBufferMs?: number;
    unitStateBufferMs?: number;
    testStateBufferMs?: number;
  };
};

type InvalidXmlExpectation = {
  fixture: string;
  sourcePath: string;
  kind: "source-package" | "participant-roster";
  diagnosticCode: string;
};

type ValidXmlExpectation = {
  fixture: string;
  sourcePath: string;
  kind: "source-package";
  bookletKey: string;
  unitKeys: string[];
};

export type BookletCorpus = {
  sourceCommit: string;
  booklets: BookletExpectation[];
  systemBooklets: BookletExpectation[];
  roster: {
    fixture: string;
    participantLoginKeys: string[];
    excludedOperationalLoginKeys: string[];
  };
  legacyRosters: Array<{
    fixture: string;
    participantLoginKeys: string[];
    operationalLoginKeys: string[];
  }>;
  validXml: ValidXmlExpectation[];
  invalidXml: InvalidXmlExpectation[];
};

export function readBookletCorpus(originalTestcenterCorpusRoot: string): BookletCorpus {
  return JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as BookletCorpus;
}
