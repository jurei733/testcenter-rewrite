import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import type { BookletWorkspace } from "./workspace.js";

export async function checkBookletReleases(workspace: BookletWorkspace) {
  const { corpus, tenantKey, workspaceKey, requestJson } = workspace;
  const releaseIdsByBookletKey = new Map<string, string>();
  for (const expectation of [...corpus.booklets, ...corpus.systemBooklets]) {
    const fixtureContent = readFileSync(
      resolve(originalTestcenterCorpusRoot, expectation.fixture),
      "utf8"
    );
    if (expectation.sha256) {
      assert.equal(
        createHash("sha256").update(fixtureContent).digest("hex"),
        expectation.sha256,
        expectation.sourcePath
      );
      assert.match(expectation.sourceCommit ?? "", /^[a-f0-9]{40}$/);
    }
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
      {
        method: "POST",
        body: {
          fileName: expectation.fixture.split("/").at(-1),
          mediaType: "application/xml",
          sourceDocument: fixtureContent
        }
      }
    );
    assert.equal(sourcePackage.status, 201, expectation.sourcePath);

    const importResult = await requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: { contentReleaseId: string } | null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
    });
    assert.equal(importResult.status, 201, expectation.sourcePath);
    assert.equal(
      importResult.body.importJob.status,
      "completed",
      `${expectation.sourcePath}: ${JSON.stringify(importResult.body.importJob.diagnostics)}`
    );
    assert.deepEqual(
      importResult.body.importJob.diagnostics,
      [],
      expectation.sourcePath
    );
    assert.ok(importResult.body.stagedContentRelease, expectation.sourcePath);
    releaseIdsByBookletKey.set(
      expectation.bookletKey,
      importResult.body.stagedContentRelease.contentReleaseId
    );

    const contentRelease = await requestJson<{
      contentReleaseDetail: {
        contentRelease: {
          runtimeSnapshot: {
            bookletEntries: Array<{
              bookletKey: string;
              displayLabel: string;
              policy?: {
                navigation: {
                  requirePresentationComplete: string;
                  requireResponseComplete: string;
                  unitMenuEnabled: boolean;
                  unitControls: string;
                  unitLabel: string;
                  unitListEnabled: boolean;
                  backwardButton?: string;
                  forwardButton?: string;
                  playerEnd: string;
                };
                player: {
                  logPolicy: string;
                  pagingMode: string;
                  restoreCurrentPageOnReturn: boolean;
                  pageNavigation: {
                    labelMode: string;
                    controlsHidden: boolean;
                  };
                };
                completion: { lockOnTermination: boolean };
                display: {
                  headerHidden?: boolean;
                  headerContent: string;
                  unitTitle: boolean;
                  fullscreenPrompt: boolean;
                  fullscreenButton: boolean;
                  reloadButton: boolean;
                  silentMode: boolean;
                };
                timing: {
                  showTimeLeft: boolean;
                  warningMinutes: number[];
                };
                persistence: {
                  unitResponsesBufferMs: number;
                  unitStateBufferMs: number;
                  testStateBufferMs: number;
                };
              };
              stateEntries?: Array<{ stateKey: string }>;
              testletEntries?: Array<{
                testletKey: string;
                parentTestletKey?: string | null;
                restrictions?: {
                  show?: { stateKey: string; optionKey: string };
                  codeToEnter?: { code: string; prompt: string };
                  timeMax?: { minutes: number; leave: string };
                  denyNavigationOnIncomplete?: {
                    presentation?: string;
                    response?: string;
                  };
                  lockAfterLeaving?: { confirm: boolean; scope: string };
                };
              }>;
              unitEntries: Array<{ unitKey: string; shortLabel?: string }>;
            }>;
          };
        };
      };
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}`
    );
    assert.equal(contentRelease.status, 200, expectation.sourcePath);
    const booklet =
      contentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot.bookletEntries.find(
        candidate => candidate.bookletKey === expectation.bookletKey
      );
    assert.ok(
      booklet,
      `${expectation.sourcePath}: imported ${contentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot.bookletEntries
        .map(candidate => candidate.bookletKey)
        .join(", ")}`
    );
    assert.equal(booklet.displayLabel, expectation.displayLabel);
    assert.deepEqual(
      booklet.unitEntries.map(unit => unit.unitKey),
      expectation.unitKeys,
      expectation.sourcePath
    );
    if (expectation.unitShortLabels) {
      assert.deepEqual(
        booklet.unitEntries.map(unit => unit.shortLabel ?? ""),
        expectation.unitShortLabels,
        expectation.sourcePath
      );
    }
    if (expectation.topLevelTestletCount != null) {
      assert.equal(
        booklet.testletEntries?.filter(testlet => !testlet.parentTestletKey)
          .length,
        expectation.topLevelTestletCount,
        expectation.sourcePath
      );
    }
    if (expectation.stateKeys) {
      assert.deepEqual(
        booklet.stateEntries?.map(state => state.stateKey),
        expectation.stateKeys,
        expectation.sourcePath
      );
    }
    if (expectation.showRules) {
      assert.deepEqual(
        booklet.testletEntries?.flatMap(testlet => {
          const show = testlet.restrictions?.show;
          return show
            ? [[testlet.testletKey, show.stateKey, show.optionKey]]
            : [];
        }),
        expectation.showRules,
        expectation.sourcePath
      );
    }
    if (expectation.testletTimeMax) {
      assert.deepEqual(
        booklet.testletEntries?.flatMap(testlet => {
          const timeMax = testlet.restrictions?.timeMax;
          return timeMax
            ? [[testlet.testletKey, timeMax.minutes, timeMax.leave]]
            : [];
        }),
        expectation.testletTimeMax,
        expectation.sourcePath
      );
    }
    if (expectation.testletRestrictions) {
      for (const restrictionExpectation of expectation.testletRestrictions) {
        const testlet: NonNullable<
          typeof booklet.testletEntries
        >[number] | undefined = booklet.testletEntries?.find(
          candidate => candidate.testletKey === restrictionExpectation.testletKey
        );
        assert.ok(testlet, expectation.sourcePath);
        if (restrictionExpectation.codeToEnter !== undefined) {
          assert.equal(
            testlet.restrictions?.codeToEnter?.code,
            restrictionExpectation.codeToEnter,
            expectation.sourcePath
          );
        }
        if (restrictionExpectation.timeMax) {
          assert.deepEqual(
            [
              testlet.restrictions?.timeMax?.minutes,
              testlet.restrictions?.timeMax?.leave
            ],
            restrictionExpectation.timeMax,
            expectation.sourcePath
          );
        }
        if (restrictionExpectation.denyNavigation) {
          assert.deepEqual(
            [
              testlet.restrictions?.denyNavigationOnIncomplete?.presentation,
              testlet.restrictions?.denyNavigationOnIncomplete?.response
            ],
            restrictionExpectation.denyNavigation,
            expectation.sourcePath
          );
        }
        if (restrictionExpectation.lockAfterLeaving) {
          assert.deepEqual(
            [
              testlet.restrictions?.lockAfterLeaving?.confirm,
              testlet.restrictions?.lockAfterLeaving?.scope
            ],
            restrictionExpectation.lockAfterLeaving,
            expectation.sourcePath
          );
        }
      }
    }
    if (!expectation.policy) {
      continue;
    }
    assert.ok(booklet.policy, expectation.sourcePath);
    if (expectation.policy.logPolicy) {
      assert.equal(booklet.policy.player.logPolicy, expectation.policy.logPolicy);
    }
    if (expectation.policy.pagingMode) {
      assert.equal(booklet.policy.player.pagingMode, expectation.policy.pagingMode);
    }
    if (expectation.policy.headerContent) {
      assert.equal(
        booklet.policy.display.headerContent,
        expectation.policy.headerContent
      );
    }
    if (expectation.policy.headerHidden !== undefined) {
      assert.equal(
        booklet.policy.display.headerHidden,
        expectation.policy.headerHidden,
        expectation.sourcePath
      );
    }
    if (expectation.policy.unitMenuEnabled !== undefined) {
      assert.equal(
        booklet.policy.navigation.unitMenuEnabled,
        expectation.policy.unitMenuEnabled
      );
    }
    if (expectation.policy.unitControls) {
      assert.equal(
        booklet.policy.navigation.unitControls,
        expectation.policy.unitControls
      );
    }
    if (expectation.policy.unitLabel) {
      assert.equal(
        booklet.policy.navigation.unitLabel,
        expectation.policy.unitLabel
      );
    }
    if (expectation.policy.unitListEnabled !== undefined) {
      assert.equal(
        booklet.policy.navigation.unitListEnabled,
        expectation.policy.unitListEnabled
      );
    }
    if (expectation.policy.backwardButton) {
      assert.equal(
        booklet.policy.navigation.backwardButton,
        expectation.policy.backwardButton,
        expectation.sourcePath
      );
    }
    if (expectation.policy.forwardButton) {
      assert.equal(
        booklet.policy.navigation.forwardButton,
        expectation.policy.forwardButton,
        expectation.sourcePath
      );
    }
    if (expectation.policy.playerEnd) {
      assert.equal(
        booklet.policy.navigation.playerEnd,
        expectation.policy.playerEnd
      );
    }
    if (expectation.policy.requirePresentationComplete) {
      assert.equal(
        booklet.policy.navigation.requirePresentationComplete,
        expectation.policy.requirePresentationComplete,
        expectation.sourcePath
      );
    }
    if (expectation.policy.requireResponseComplete) {
      assert.equal(
        booklet.policy.navigation.requireResponseComplete,
        expectation.policy.requireResponseComplete,
        expectation.sourcePath
      );
    }
    if (expectation.policy.restoreCurrentPageOnReturn !== undefined) {
      assert.equal(
        booklet.policy.player.restoreCurrentPageOnReturn,
        expectation.policy.restoreCurrentPageOnReturn
      );
    }
    if (expectation.policy.pageLabel !== undefined) {
      assert.equal(
        booklet.policy.player.pageNavigation.labelMode,
        expectation.policy.pageLabel,
        expectation.sourcePath
      );
    }
    if (expectation.policy.pageControlsHidden !== undefined) {
      assert.equal(
        booklet.policy.player.pageNavigation.controlsHidden,
        expectation.policy.pageControlsHidden,
        expectation.sourcePath
      );
    }
    if (expectation.policy.lockOnTermination !== undefined) {
      assert.equal(
        booklet.policy.completion.lockOnTermination,
        expectation.policy.lockOnTermination
      );
    }
    if (expectation.policy.unitTitle !== undefined) {
      assert.equal(booklet.policy.display.unitTitle, expectation.policy.unitTitle);
    }
    if (expectation.policy.fullscreenPrompt !== undefined) {
      assert.equal(
        booklet.policy.display.fullscreenPrompt,
        expectation.policy.fullscreenPrompt
      );
    }
    if (expectation.policy.fullscreenButton !== undefined) {
      assert.equal(
        booklet.policy.display.fullscreenButton,
        expectation.policy.fullscreenButton
      );
    }
    if (expectation.policy.reloadButton !== undefined) {
      assert.equal(
        booklet.policy.display.reloadButton,
        expectation.policy.reloadButton,
        expectation.sourcePath
      );
    }
    if (expectation.policy.silentMode !== undefined) {
      assert.equal(
        booklet.policy.display.silentMode,
        expectation.policy.silentMode,
        expectation.sourcePath
      );
    }
    if (expectation.policy.showTimeLeft !== undefined) {
      assert.equal(
        booklet.policy.timing.showTimeLeft,
        expectation.policy.showTimeLeft
      );
    }
    if (expectation.policy.warningMinutes) {
      assert.deepEqual(
        booklet.policy.timing.warningMinutes,
        expectation.policy.warningMinutes
      );
    }
    if (expectation.policy.unitResponsesBufferMs !== undefined) {
      assert.equal(
        booklet.policy.persistence.unitResponsesBufferMs,
        expectation.policy.unitResponsesBufferMs
      );
    }
    if (expectation.policy.unitStateBufferMs !== undefined) {
      assert.equal(
        booklet.policy.persistence.unitStateBufferMs,
        expectation.policy.unitStateBufferMs
      );
    }
    if (expectation.policy.testStateBufferMs !== undefined) {
      assert.equal(
        booklet.policy.persistence.testStateBufferMs,
        expectation.policy.testStateBufferMs
      );
    }
  }

  return { releaseIdsByBookletKey };
}

export type BookletReleases = Awaited<ReturnType<typeof checkBookletReleases>>;
