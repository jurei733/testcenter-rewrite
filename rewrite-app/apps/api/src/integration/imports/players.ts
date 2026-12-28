import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot, readBrotliBase64Fixture } from "../fixtures/corpus.js";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";

export async function checkOfficialVeronaPlayers(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  type VeronaSimplePlayerPackage = {
    fixture: string;
    sourceUrl: string;
    sha256: string;
    playerKey: string;
    playerModuleVersion: string;
    playerApiVersion: string;
    metadataFormat: string;
    unitDefinitionType?: string;
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { veronaSimplePlayerPackages: VeronaSimplePlayerPackage[] };
  assert.equal(corpus.veronaSimplePlayerPackages.length, 4);

  for (const expectation of corpus.veronaSimplePlayerPackages) {
    const apiMajor = expectation.playerApiVersion.split(".")[0];
    assert.ok(apiMajor);
    const playerDocument = readBrotliBase64Fixture(
      resolve(originalTestcenterCorpusRoot, expectation.fixture)
    );
    assert.equal(
      createHash("sha256").update(playerDocument).digest("hex"),
      expectation.sha256,
      expectation.sourceUrl
    );

    const bookletKey = `BOOKLET.OFFICIAL.VERONA-${apiMajor}`;
    const unitKey = `UNIT.OFFICIAL.VERONA-${apiMajor}`;
    const zipPayload = createZipBase64([
      {
        fileName: "export/imsmanifest.xml",
        content: `
          <manifest>
            <resources>
              <resource identifier="${bookletKey}" href="booklets/Booklet.xml" />
              <resource identifier="${unitKey}" href="units/Unit.xml" />
              <resource identifier="${expectation.playerKey}" href="players/Player.html" />
            </resources>
          </manifest>
        `
      },
      {
        fileName: "export/booklets/Booklet.xml",
        content: `
          <Booklet>
            <Metadata><Id>${bookletKey}</Id><Label>Official Verona ${apiMajor}</Label></Metadata>
            <Units><Unit id="${unitKey}" label="Official Unit" /></Units>
          </Booklet>
        `
      },
      {
        fileName: "export/units/Unit.xml",
        content: `
          <Unit>
            <Metadata><Id>${unitKey}</Id><Label>Official Unit</Label></Metadata>
            <Definition player="${expectation.playerKey}" type="${expectation.unitDefinitionType}"><![CDATA[
              <fieldset><legend>Official Verona ${apiMajor} item</legend><input name="answer" /></fieldset>
            ]]></Definition>
          </Unit>
        `
      },
      {
        fileName: "export/players/Player.html",
        content: playerDocument
      }
    ]);
    const tenantKey = `integration-tenant-official-verona-${apiMajor}-player`;
    const workspaceKey = `integration-workspace-official-verona-${apiMajor}-player`;
    await requestJson("/api/v1/platform/tenants", {
      method: "POST",
      body: { tenantKey, displayName: tenantKey }
    });
    await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
      method: "POST",
      body: { workspaceKey, displayName: workspaceKey }
    });
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: `official-verona-${apiMajor}-player.zip`,
        mediaType: "application/zip",
        sourceDocument: `data:application/zip;base64,${zipPayload}`
      }
    });
    const importResult = await requestJson<{
      importJob: {
        status: string;
        diagnostics: Array<{ severity: string; code: string }>;
      };
      stagedContentRelease: { contentReleaseId: string } | null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
    });
    assert.equal(importResult.status, 201);
    assert.equal(
      importResult.body.importJob.status,
      "completed",
      JSON.stringify(importResult.body.importJob.diagnostics)
    );
    assert.ok(importResult.body.stagedContentRelease?.contentReleaseId);
    assert.equal(
      importResult.body.importJob.diagnostics.some(
        diagnostic => diagnostic.severity === "error"
      ),
      false,
      JSON.stringify(importResult.body.importJob.diagnostics)
    );
    assert.equal(
      importResult.body.importJob.diagnostics.some(
        diagnostic =>
          diagnostic.code === "source_document_player_metadata_missing" &&
          diagnostic.severity === "warning"
      ),
      expectation.metadataFormat === "legacy-meta-element",
      JSON.stringify(importResult.body.importJob.diagnostics)
    );
  }
}

export async function checkIndependentPlayerFamilies(
  { baseUrl, requestJson }: Pick<IntegrationHttp, "baseUrl" | "requestJson">
): Promise<void> {
  type VeronaPlayerFamilyPackage = {
    family: string;
    playerFixture: string;
    definitionFixture: string;
    definitionEncoding: "base64" | "utf8";
    playerSourceUrl: string;
    definitionSourceUrl: string;
    playerSha256: string;
    definitionSha256: string;
    playerKey: string;
    playerModuleId: string;
    playerModuleVersion: string;
    playerApiVersion: string;
    metadataApiVersion: string;
    metadataFormat: string;
    unitDefinitionType: string;
    unitStateType: string;
    resourceFixture?: string;
    resourceEncoding?: "base64";
    resourceSha256?: string;
    requiredResourceId?: string;
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { veronaPlayerFamilyPackages: VeronaPlayerFamilyPackage[] };
  assert.equal(corpus.veronaPlayerFamilyPackages.length, 12);

  for (const expectation of corpus.veronaPlayerFamilyPackages) {
    const playerDocument = readBrotliBase64Fixture(
      resolve(originalTestcenterCorpusRoot, expectation.playerFixture)
    );
    const storedDefinition = readFileSync(
      resolve(originalTestcenterCorpusRoot, expectation.definitionFixture),
      "utf8"
    );
    const definitionBuffer = expectation.definitionEncoding === "base64"
      ? Buffer.from(storedDefinition.trim(), "base64")
      : Buffer.from(storedDefinition, "utf8");
    const definitionDocument = definitionBuffer.toString("utf8");
    const resourcePackage = expectation.resourceFixture
      ? Buffer.from(
          readFileSync(
            resolve(originalTestcenterCorpusRoot, expectation.resourceFixture),
            "utf8"
          ).trim(),
          "base64"
        )
      : null;
    assert.equal(
      createHash("sha256").update(playerDocument).digest("hex"),
      expectation.playerSha256,
      expectation.playerSourceUrl
    );
    assert.equal(
      createHash("sha256").update(definitionBuffer).digest("hex"),
      expectation.definitionSha256,
      expectation.definitionSourceUrl
    );
    if (resourcePackage) {
      assert.equal(expectation.resourceEncoding, "base64");
      assert.equal(
        createHash("sha256").update(resourcePackage).digest("hex"),
        expectation.resourceSha256
      );
      assert.ok(expectation.requiredResourceId);
    }
    if (expectation.metadataFormat === "legacy-html-meta") {
      assert.match(
        playerDocument,
        new RegExp(
          `<meta[^>]+name="application-name"[^>]+content="${expectation.playerModuleId}"`
        )
      );
      assert.match(
        playerDocument,
        new RegExp(`data-version="${expectation.playerModuleVersion}"`)
      );
      assert.match(
        playerDocument,
        new RegExp(`data-api-version="${expectation.playerApiVersion}"`)
      );
    } else {
      const usesCurrentJsonMetadata = expectation.metadataFormat.startsWith(
        "metadata-"
      );
      assert.match(
        playerDocument,
        new RegExp(
          `"${usesCurrentJsonMetadata ? "id" : "@id"}"\\s*:\\s*"${expectation.playerModuleId}"`
        )
      );
      assert.match(
        playerDocument,
        new RegExp(`"version"\\s*:\\s*"${expectation.playerModuleVersion}"`)
      );
      assert.match(
        playerDocument,
        new RegExp(
          `"${usesCurrentJsonMetadata ? "specVersion" : "apiVersion"}"\\s*:\\s*"${expectation.metadataApiVersion}"`
        )
      );
    }
    if (expectation.metadataFormat === "metadata-2.0") {
      assert.match(playerDocument, /"metadataVersion"\s*:\s*"2\.0"/);
    } else if (expectation.metadataFormat === "metadata-3.1-with-legacy-extensions") {
      assert.match(playerDocument, /"metadataVersion"\s*:\s*"3\.1"/);
    } else if (expectation.metadataFormat === "legacy-jsonld") {
      assert.match(
        playerDocument,
        new RegExp(`data-api-version="${expectation.playerApiVersion}"`)
      );
    }

    const packageSuffix = [
      expectation.playerModuleId.replaceAll("iqb-player-", ""),
      expectation.playerModuleVersion.replaceAll(".", "-")
    ].join("-");
    const bookletKey = `BOOKLET.OFFICIAL.${packageSuffix.toUpperCase()}`;
    const unitKey = `UNIT.OFFICIAL.${packageSuffix.toUpperCase()}`;
    const zipPayload = createZipBase64([
      {
        fileName: "export/imsmanifest.xml",
        content: `
          <manifest>
            <resources>
              <resource identifier="${bookletKey}" href="booklets/Booklet.xml" />
              <resource identifier="${unitKey}" href="units/Unit.xml" />
              <resource identifier="${expectation.playerKey}" href="players/Player.html" />
              ${resourcePackage ? `<resource identifier="${expectation.requiredResourceId}" href="resources/${expectation.requiredResourceId}" />` : ""}
            </resources>
          </manifest>
        `
      },
      {
        fileName: "export/booklets/Booklet.xml",
        content: `
          <Booklet>
            <Metadata><Id>${bookletKey}</Id><Label>${expectation.family}</Label></Metadata>
            <Units><Unit id="${unitKey}" label="${expectation.family}" /></Units>
          </Booklet>
        `
      },
      {
        fileName: "export/units/Unit.xml",
        content: `
          <Unit>
            <Metadata><Id>${unitKey}</Id><Label>${expectation.family}</Label></Metadata>
            <Definition player="${expectation.playerKey}"${expectation.unitDefinitionType ? ` type="${expectation.unitDefinitionType}"` : ""}><![CDATA[${definitionDocument}]]></Definition>
            ${resourcePackage ? `<Dependencies><File for="player">${expectation.requiredResourceId}</File></Dependencies>` : ""}
          </Unit>
        `
      },
      {
        fileName: "export/players/Player.html",
        content: playerDocument
      },
      ...(resourcePackage
        ? [{
            fileName: `export/resources/${expectation.requiredResourceId}`,
            content: resourcePackage
          }]
        : [])
    ]);
    const tenantKey = `integration-tenant-official-${packageSuffix}-player`;
    const workspaceKey = `integration-workspace-official-${packageSuffix}-player`;
    await requestJson("/api/v1/platform/tenants", {
      method: "POST",
      body: { tenantKey, displayName: tenantKey }
    });
    await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
      method: "POST",
      body: { workspaceKey, displayName: workspaceKey }
    });
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: `official-${packageSuffix}-player.zip`,
        mediaType: "application/zip",
        sourceDocument: `data:application/zip;base64,${zipPayload}`
      }
    });
    const importResult = await requestJson<{
      importJob: {
        status: string;
        diagnostics: Array<{ severity: string; code: string }>;
      };
      stagedContentRelease: { contentReleaseId: string } | null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
    });
    assert.equal(importResult.status, 201);
    assert.equal(
      importResult.body.importJob.status,
      "completed",
      JSON.stringify(importResult.body.importJob.diagnostics)
    );
    assert.ok(importResult.body.stagedContentRelease?.contentReleaseId);
    assert.equal(
      importResult.body.importJob.diagnostics.some(
        diagnostic => diagnostic.severity === "error"
      ),
      false,
      JSON.stringify(importResult.body.importJob.diagnostics)
    );
    assert.equal(
      importResult.body.importJob.diagnostics.some(
        diagnostic => diagnostic.code === "source_document_player_metadata_missing"
      ),
      false,
      JSON.stringify(importResult.body.importJob.diagnostics)
    );
    if (resourcePackage) {
      const contentReleaseId =
        importResult.body.stagedContentRelease?.contentReleaseId;
      assert.ok(contentReleaseId);
      const activation = await requestJson(
        `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
          `/content-releases/${contentReleaseId}/activate`,
        { method: "POST", body: {} }
      );
      assert.equal(activation.status, 200);
      const roster = await requestJson(
        `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
        {
          method: "POST",
          body: {
            rosterText: [{
              loginKey: `participant-${packageSuffix}`,
              groupKey: `group:${packageSuffix}`,
              bookletKey,
              executionMode: "run-hot-return"
            }]
          }
        }
      );
      assert.equal(roster.status, 201);
      const signIn = await requestJson<{
        participantSession: { participantSessionId: string };
      }>("/api/v1/participant/auth/sign-in", {
        method: "POST",
        body: {
          tenantKey,
          workspaceKey,
          loginKey: `participant-${packageSuffix}`
        }
      });
      assert.equal(signIn.status, 200);
      const participantSessionId =
        signIn.body.participantSession.participantSessionId;
      const resume = await requestJson(
        `/api/v1/participant/sessions/${participantSessionId}/resume`,
        { method: "POST", body: { bookletKey } }
      );
      assert.equal(resume.status, 200);
      const resourceState = await requestJson<{ currentRunState: { resourceBasePath: string } }>(
        `/api/v1/participant/sessions/${participantSessionId}/current-state`);
      assert.equal(resourceState.status, 200);
      const resourceBaseUrl = `${baseUrl}${resourceState.body.currentRunState.resourceBasePath}/IB_SAMPLE_2025`;
      const runtimeResponse = await fetch(
        `${resourceBaseUrl}/runtimes/ib-runtime.9.9.0.html`
      );
      assert.equal(runtimeResponse.status, 200);
      assert.match(
        runtimeResponse.headers.get("content-type") ?? "",
        /^text\/html/
      );
      assert.equal(runtimeResponse.headers.get("x-frame-options"), null);
      const adaptedRuntime = await runtimeResponse.text();
      assert.equal(
        adaptedRuntime.match(
          /data-testcenter-compatibility="dipf-opaque-parent-origin"/g
        )?.length,
        1
      );
      assert.match(adaptedRuntime, /event\.source !== window\.parent/);
      assert.match(adaptedRuntime, /origin: window\.location\.origin/);
      const runtimeRangeResponse = await fetch(
        `${resourceBaseUrl}/runtimes/ib-runtime.9.9.0.html`,
        { headers: { range: "bytes=0-14" } }
      );
      assert.equal(runtimeRangeResponse.status, 206);
      assert.equal(
        await runtimeRangeResponse.text(),
        adaptedRuntime.slice(0, 15)
      );
      assert.equal(
        runtimeRangeResponse.headers.get("content-range"),
        `bytes 0-14/${Buffer.byteLength(adaptedRuntime, "utf8")}`
      );
      const runtimeScriptResponse = await fetch(
        `${resourceBaseUrl}/runtimes/9.9.0/main.220e1b93.js`
      );
      assert.equal(runtimeScriptResponse.status, 200);
      assert.equal(
        runtimeScriptResponse.headers.get("content-type"),
        "text/javascript; charset=utf-8"
      );
      const adaptedRuntimeScript = await runtimeScriptResponse.text();
      assert.match(
        adaptedRuntimeScript,
        /i=n===window\.parent\|\|void 0===t/
      );
      assert.equal(
        adaptedRuntimeScript.match(/i=n===window\.parent/g)?.length,
        1
      );
      const runtimeScriptRangeResponse = await fetch(
        `${resourceBaseUrl}/runtimes/9.9.0/main.220e1b93.js`,
        { headers: { range: "bytes=0-14" } }
      );
      assert.equal(runtimeScriptRangeResponse.status, 206);
      assert.equal(
        await runtimeScriptRangeResponse.text(),
        adaptedRuntimeScript.slice(0, 15)
      );
      assert.equal(
        runtimeScriptRangeResponse.headers.get("content-range"),
        `bytes 0-14/${Buffer.byteLength(adaptedRuntimeScript, "utf8")}`
      );
      const unrelatedHtmlResponse = await fetch(
        `${resourceBaseUrl}/units/Simple/external-resources/example.html`
      );
      assert.equal(unrelatedHtmlResponse.status, 200);
      assert.equal(
        createHash("sha256")
          .update(Buffer.from(await unrelatedHtmlResponse.arrayBuffer()))
          .digest("hex"),
        "55c95775f14258f86772b6f2883b37093a8b5099b4a5a2e58e476fcc8d0852d4"
      );
    }
  }
}
