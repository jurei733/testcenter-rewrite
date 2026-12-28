import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot, readBrotliBase64Fixture } from "../fixtures/corpus.js";
import { type ZipFixtureEntry, createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";
import {
  createVeronaPlayerMetadataV2,
  createLegacyVeronaPlayerMetadata,
  createExperimentalVeronaPlayerMetadata,
  createVeronaPlayerMetadataV3
} from "../fixtures/verona.js";

export async function checkIncompleteCodingScheme(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-coding-import-errors";
  const workspaceKey = "integration-workspace-coding-import-errors";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const cases = [
    {
      name: "missing",
      schemeDocument: null,
      expectedCode: "source_document_coding_scheme_missing"
    },
    {
      name: "invalid",
      schemeDocument: JSON.stringify({ version: "3.0", variableCodings: {} }),
      expectedCode: "source_document_coding_scheme_invalid"
    },
    {
      name: "newer-major",
      schemeDocument: JSON.stringify({ version: "4.0", variableCodings: [] }),
      expectedCode: "source_document_coding_scheme_version_unsupported"
    }
  ];
  for (const testCase of cases) {
    const entries: ZipFixtureEntry[] = [
      { fileName: "imsmanifest.xml", content: "<manifest/>" },
      {
        fileName: "units/Unit.xml",
        content: `
          <Unit>
            <Metadata><Id>UNIT.CODING.ERROR</Id><Label>Coding Error Unit</Label></Metadata>
            <CodingSchemeRef schemer="iqb-schemer@2.1" schemeType="iqb@3.0">../schemes/coding-scheme.vocs.json</CodingSchemeRef>
          </Unit>
        `
      },
      ...(testCase.schemeDocument === null
        ? []
        : [
            {
              fileName: "schemes/coding-scheme.vocs.json",
              content: testCase.schemeDocument
            }
          ])
    ];
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: `coding-scheme-${testCase.name}.zip`,
        mediaType: "application/zip",
        sourceDocument: `data:application/zip;base64,${createZipBase64(entries)}`
      }
    });
    const importResult = await requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
    });
    assert.equal(importResult.status, 201);
    assert.equal(importResult.body.importJob.status, "failed");
    assert.equal(importResult.body.stagedContentRelease, null);
    assert.ok(
      importResult.body.importJob.diagnostics.some(
        diagnostic => diagnostic.code === testCase.expectedCode
      )
    );
  }
}

export async function checkInvalidVeronaMetadata(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-player-metadata-errors";
  const workspaceKey = "integration-workspace-player-metadata-errors";
  const playerKey = "verona-player-simple@6.0";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const cases = [
    {
      name: "invalid-json",
      metadataDocument: "{",
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "not valid JSON"
    },
    {
      name: "missing-spec-version",
      metadataDocument: createVeronaPlayerMetadataV2({
        specVersion: undefined
      }),
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "specVersion"
    },
    {
      name: "non-player",
      metadataDocument: createVeronaPlayerMetadataV2({ type: "editor" }),
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "does not describe a Verona player"
    },
    {
      name: "missing-name",
      metadataDocument: createVeronaPlayerMetadataV2({ name: undefined }),
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "field 'name'"
    },
    {
      name: "legacy-missing-name",
      metadataDocument: createLegacyVeronaPlayerMetadata({ name: undefined }),
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "field 'name'"
    },
    {
      name: "experimental-missing-name",
      metadataDocument: createExperimentalVeronaPlayerMetadata({
        name: undefined
      }),
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "field 'name'"
    },
    {
      name: "experimental-invalid-schema",
      metadataDocument: createExperimentalVeronaPlayerMetadata({
        "$schema": "not a URI"
      }),
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "field '$schema'"
    },
    {
      name: "invalid-id",
      metadataDocument: createVeronaPlayerMetadataV2({ id: "6 player" }),
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "field 'id'"
    },
    {
      name: "invalid-name-language",
      metadataDocument: createVeronaPlayerMetadataV2({
        name: [{ lang: "EN", value: "Player" }]
      }),
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "name[0].lang"
    },
    {
      name: "invalid-semver",
      metadataDocument: createVeronaPlayerMetadataV2({ version: "6.0" }),
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "field 'version'"
    },
    {
      name: "invalid-dependency",
      metadataDocument: createVeronaPlayerMetadataV2({
        dependencies: [{ id: "runtime-file", type: "FILE", required: true }]
      }),
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "dependencies[0].type"
    },
    {
      name: "invalid-maintainer-uri",
      metadataDocument: createVeronaPlayerMetadataV2({
        maintainer: { url: "not a uri" }
      }),
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "maintainer.url"
    },
    {
      name: "v3-invalid-type",
      metadataDocument: createVeronaPlayerMetadataV3({ type: "Player" }),
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "field 'type'"
    },
    {
      name: "v3-unknown-property",
      metadataDocument: createVeronaPlayerMetadataV3({ customField: true }),
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "customField"
    },
    {
      name: "v3-model-before-3-1",
      metadataDocument: createVeronaPlayerMetadataV3({
        metadataVersion: "3.0",
        model: "iqb-aspect@2.0"
      }),
      expectedCode: "source_document_player_metadata_invalid",
      expectedMessage: "property 'model'"
    },
    {
      name: "unsupported-api",
      metadataDocument: createVeronaPlayerMetadataV2({
        specVersion: "7.0"
      }),
      expectedCode: "source_document_player_api_version_unsupported",
      expectedMessage: "unsupported API version '7.0'"
    },
    {
      name: "legacy-unsupported-api",
      metadataDocument: createLegacyVeronaPlayerMetadata({
        apiVersion: "7.0.0"
      }),
      expectedCode: "source_document_player_api_version_unsupported",
      expectedMessage: "unsupported API version '7.0'"
    },
    {
      name: "module-version-mismatch",
      metadataDocument: createVeronaPlayerMetadataV2({
        version: "5.0.0"
      }),
      expectedCode: "source_document_player_version_mismatch",
      expectedMessage: "declares module version '5.0.0'"
    },
    {
      name: "legacy-module-version-mismatch",
      playerKey: "verona-player-simple-5.0",
      metadataDocument: createVeronaPlayerMetadataV2({}),
      expectedCode: "source_document_player_version_mismatch",
      expectedMessage: "references player module version '5.0'"
    },
    {
      name: "identity-mismatch",
      metadataDocument: createVeronaPlayerMetadataV2({
        id: "different-player"
      }),
      expectedCode: "source_document_player_identity_mismatch",
      expectedMessage: "declares id 'different-player'"
    },
    {
      name: "unsupported-metadata-version",
      metadataDocument: createVeronaPlayerMetadataV2({
        metadataVersion: "4.0"
      }),
      expectedCode: "source_document_player_metadata_version_unsupported",
      expectedMessage: "unsupported metadataVersion '4.0'"
    }
  ];
  for (const testCase of cases) {
    const referencedPlayerKey =
      "playerKey" in testCase ? testCase.playerKey : playerKey;
    const zipPayload = createZipBase64([
      {
        fileName: "export/imsmanifest.xml",
        content: `
          <manifest>
            <resources>
              <resource identifier="UNIT.PLAYER.ERROR" href="units/Unit.xml" />
              <resource identifier="${referencedPlayerKey}" href="players/player.html" />
            </resources>
          </manifest>
        `
      },
      {
        fileName: "export/units/Unit.xml",
        content: `
          <Unit>
            <Metadata><Id>UNIT.PLAYER.ERROR</Id><Label>Player Error Unit</Label></Metadata>
            <Definition player="${referencedPlayerKey}"><![CDATA[<p>Player metadata validation</p>]]></Definition>
          </Unit>
        `
      },
      {
        fileName: "export/players/player.html",
        content: `<!doctype html><script type="application/ld+json">${testCase.metadataDocument}</script><main>Player</main>`
      }
    ]);
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: `player-metadata-${testCase.name}.zip`,
        mediaType: "application/zip",
        sourceDocument: `data:application/zip;base64,${zipPayload}`
      }
    });
    const importResult = await requestJson<{
      importJob: {
        status: string;
        diagnostics: Array<{ code: string; message: string }>;
      };
      stagedContentRelease: null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
    });
    assert.equal(importResult.status, 201);
    assert.equal(importResult.body.importJob.status, "failed");
    assert.equal(importResult.body.stagedContentRelease, null);
    const matchingDiagnostic = importResult.body.importJob.diagnostics.find(
      diagnostic => diagnostic.code === testCase.expectedCode
    );
    assert.ok(matchingDiagnostic);
    assert.ok(
      matchingDiagnostic.message.includes(testCase.expectedMessage),
      `Expected '${matchingDiagnostic.message}' to include '${testCase.expectedMessage}'.`
    );
  }
}

export async function checkSupportedVeronaMetadata(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-player-metadata-generations";
  const workspaceKey = "integration-workspace-player-metadata-generations";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const cases = [
    {
      name: "metadata-1",
      playerId: "first-generation-player",
      playerVersion: "1.8",
      metadataDocument: createVeronaPlayerMetadataV2({
        id: "first-generation-player",
        version: "1.8.2",
        metadataVersion: "1.0",
        dependencies: [{
          id: "runtime_file",
          description: "Original dependency shape without a type",
          required: true
        }]
      })
    },
    {
      name: "metadata-2",
      playerId: "legacy-schema-player",
      playerVersion: "2.12",
      metadataDocument: createVeronaPlayerMetadataV2({
        id: "legacy-schema-player",
        version: "2.12.3",
        $schema:
          "https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json",
        notSupportedFeatures: ["log-policy"],
        dependencies: [{
          id: "runtime-file",
          description: "Optional runtime file",
          type: "file",
          required: false
        }],
        maintainer: {
          name: [{ value: "IQB" }],
          email: "test@example.org"
        }
      })
    },
    {
      name: "metadata-3-0",
      playerId: "strict-schema-player",
      playerVersion: "6.0",
      metadataDocument: createVeronaPlayerMetadataV3({
        id: "strict-schema-player",
        metadataVersion: "3.0",
        description: [{ lang: "en", value: "Strict schema player" }],
        dependencies: [{
          id: "runtime-file",
          description: "Optional runtime file",
          type: "FILE",
          required: false
        }]
      })
    },
    {
      name: "metadata-3-1",
      playerId: "modeled-schema-player",
      playerVersion: "6.0",
      metadataDocument: createVeronaPlayerMetadataV3({
        id: "modeled-schema-player",
        model: "iqb-aspect@2.0",
        maintainer: {
          name: [{ lang: "en", value: "IQB" }],
          url: "https://www.iqb.hu-berlin.de",
          email: "test@example.org"
        },
        code: {
          repositoryType: "git",
          repositoryUrl: "https://github.com/iqb-berlin/example",
          licenseType: "MIT",
          licenseUrl: "https://opensource.org/licenses/MIT"
        }
      })
    }
  ];

  for (const testCase of cases) {
    const bookletKey = `BOOKLET.PLAYER.${testCase.name}`;
    const unitKey = `UNIT.PLAYER.${testCase.name}`;
    const playerKey = `${testCase.playerId}@${testCase.playerVersion}`;
    const zipPayload = createZipBase64([
      {
        fileName: "export/imsmanifest.xml",
        content: `
          <manifest>
            <resources>
              <resource identifier="${bookletKey}" href="booklets/Booklet.xml" />
              <resource identifier="${unitKey}" href="units/Unit.xml" />
              <resource identifier="${playerKey}" href="players/player.html" />
            </resources>
          </manifest>
        `
      },
      {
        fileName: "export/booklets/Booklet.xml",
        content: `
          <Booklet>
            <Metadata><Id>${bookletKey}</Id><Label>Player Metadata Booklet</Label></Metadata>
            <Units><Unit id="${unitKey}" /></Units>
          </Booklet>
        `
      },
      {
        fileName: "export/units/Unit.xml",
        content: `
          <Unit>
            <Metadata><Id>${unitKey}</Id><Label>Player Metadata Unit</Label></Metadata>
            <Definition player="${playerKey}"><![CDATA[<p>Player metadata validation</p>]]></Definition>
          </Unit>
        `
      },
      {
        fileName: "export/players/player.html",
        content: `<!doctype html><script type="application/ld+json">${testCase.metadataDocument}</script><main>Player</main>`
      }
    ]);
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: `player-${testCase.name}.zip`,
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
    assert.equal(importResult.body.importJob.status, "completed");
    assert.ok(importResult.body.stagedContentRelease?.contentReleaseId);
    assert.equal(
      importResult.body.importJob.diagnostics.some(
        diagnostic => diagnostic.severity === "error"
      ),
      false
    );
  }
}

export async function checkEvaMetadata(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const corpus = JSON.parse(
    readFileSync(
      resolve(originalTestcenterCorpusRoot, "corpus.json"),
      "utf8"
    )
  ) as {
    veronaPlayerFamilyPackages: Array<{
      family: string;
      playerFixture: string;
      definitionFixture: string;
      playerKey: string;
    }>;
  };
  const eva = corpus.veronaPlayerFamilyPackages.find(
    player => player.family === "EVA scripted survey"
  );
  assert.ok(eva);
  const playerDocument = readBrotliBase64Fixture(
    resolve(originalTestcenterCorpusRoot, eva.playerFixture)
  );
  const definitionDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, eva.definitionFixture),
    "utf8"
  );
  const tenantKey = "integration-tenant-official-eva-player";
  const workspaceKey = "integration-workspace-official-eva-player";
  const bookletKey = "BOOKLET.OFFICIAL.EVA";
  const unitKey = "UNIT.OFFICIAL.EVA";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });
  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest><resources>
          <resource identifier="${bookletKey}" href="booklets/Booklet.xml" />
          <resource identifier="${unitKey}" href="units/Unit.xml" />
          <resource identifier="${eva.playerKey}" href="players/verona-player-eva-1.0.0.html" />
        </resources></manifest>
      `
    },
    {
      fileName: "export/booklets/Booklet.xml",
      content: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Official EVA</Label></Metadata>
          <Units><Unit id="${unitKey}" label="EVA survey" /></Units>
        </Booklet>
      `
    },
    {
      fileName: "export/units/Unit.xml",
      content: `
        <Unit>
          <Metadata><Id>${unitKey}</Id><Label>EVA survey</Label></Metadata>
          <Definition player="${eva.playerKey}" type="iqb-scripted@1.0"><![CDATA[${definitionDocument}]]></Definition>
        </Unit>
      `
    },
    {
      fileName: "export/players/verona-player-eva-1.0.0.html",
      content: playerDocument
    }
  ]);
  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "official-eva-1.0.0.zip",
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
  assert.equal(importResult.body.importJob.status, "completed");
  assert.ok(importResult.body.stagedContentRelease?.contentReleaseId);
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
}

export async function checkLottieMetadata(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const corpus = JSON.parse(
    readFileSync(
      resolve(originalTestcenterCorpusRoot, "corpus.json"),
      "utf8"
    )
  ) as {
    veronaPlayerFamilyPackages: Array<{
      family: string;
      playerFixture: string;
      definitionFixture: string;
      playerKey: string;
      metadataCompatibilityWarnings?: string[];
      requiredResourceId?: string;
    }>;
  };
  const lottie = corpus.veronaPlayerFamilyPackages.find(
    player => player.family === "Lottie shared-parameter interaction"
  );
  assert.ok(lottie);
  const playerDocument = readBrotliBase64Fixture(
    resolve(originalTestcenterCorpusRoot, lottie.playerFixture)
  );
  const definitionDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, lottie.definitionFixture),
    "utf8"
  );
  const avatarPackage = Buffer.from(
    createZipBase64([
      {
        fileName: "avatar.json",
        content: JSON.stringify({ animations: [] })
      }
    ]),
    "base64"
  );
  const tenantKey = "integration-tenant-official-lottie-player";
  const workspaceKey = "integration-workspace-official-lottie-player";
  const bookletKey = "BOOKLET.OFFICIAL.LOTTIE";
  const unitKey = "UNIT.OFFICIAL.LOTTIE";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest>
          <resources>
            <resource identifier="${bookletKey}" href="booklets/Booklet.xml" />
            <resource identifier="${unitKey}" href="units/Unit.xml" />
            <resource identifier="${lottie.playerKey}" href="players/iqb-player-lottie-1.2.2.html" />
            <resource identifier="${lottie.requiredResourceId}" href="resources/avatar.itcr.zip" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/Booklet.xml",
      content: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Official Lottie Player</Label></Metadata>
          <Units><Unit id="${unitKey}" /></Units>
        </Booklet>
      `
    },
    {
      fileName: "export/units/Unit.xml",
      content: `
        <Unit>
          <Metadata><Id>${unitKey}</Id><Label>Lottie shared parameters</Label></Metadata>
          <Definition player="${lottie.playerKey}"><![CDATA[${definitionDocument}]]></Definition>
          <Dependencies><File for="player">${lottie.requiredResourceId}</File></Dependencies>
        </Unit>
      `
    },
    {
      fileName: "export/players/iqb-player-lottie-1.2.2.html",
      content: playerDocument
    },
    {
      fileName: "export/resources/avatar.itcr.zip",
      content: avatarPackage
    }
  ]);
  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "official-lottie-1.2.2.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });
  assert.equal(sourcePackage.status, 201);
  const importResult = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ severity: string; code: string; message: string }>;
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
  assert.deepEqual(
    importResult.body.importJob.diagnostics.map(diagnostic => diagnostic.code),
    ["source_document_player_metadata_compatibility"]
  );
  const compatibilityDiagnostic = importResult.body.importJob.diagnostics[0];
  assert.equal(compatibilityDiagnostic?.severity, "warning");
  for (const warning of lottie.metadataCompatibilityWarnings ?? []) {
    assert.match(compatibilityDiagnostic?.message ?? "", new RegExp(
      warning.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    ));
  }
}

export async function checkLoosePlayerResolution(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-player-module-version-assembly";
  const workspaceKey = "integration-workspace-player-module-version-assembly";
  const bookletKey = "BOOKLET.PLAYER.MODULE.VERSION";
  const unitKey = "UNIT.PLAYER.MODULE.VERSION";
  const playerKey = "iqb-player-aspect@2.12";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const files = [
    {
      fileName: "Booklet.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Module Version Booklet</Label></Metadata>
          <Units><Unit id="${unitKey}" /></Units>
        </Booklet>
      `
    },
    {
      fileName: "Unit.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Unit>
          <Metadata><Id>${unitKey}</Id><Label>Module Version Unit</Label></Metadata>
          <DefinitionRef player="${playerKey}">aspect-unit.voud</DefinitionRef>
        </Unit>
      `
    },
    {
      fileName: "aspect-unit.voud",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({ id: "aspect-unit", tasks: [] })
    },
    {
      fileName: "iqb-player-aspect-2.12.3.html",
      mediaType: "text/html",
      sourceDocument:
        `<!doctype html><script type="application/ld+json">${createVeronaPlayerMetadataV2({
          id: "iqb-player-aspect",
          name: [{ lang: "de", value: "IQB Aspect Player" }],
          version: "2.12.3",
          specVersion: "6.0"
        })}</script><main>Aspect player</main>`
    }
  ];
  const sourcePackageIds: string[] = [];
  for (const file of files) {
    const upload = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: file
    });
    assert.equal(upload.status, 201);
    sourcePackageIds.push(upload.body.sourcePackage.sourcePackageId);
  }

  const assembly = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ severity: string; code: string }>;
    };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-package-assemblies`,
    {
      method: "POST",
      body: {
        fileName: "aspect-module-version.zip",
        sourcePackageIds
      }
    }
  );
  assert.equal(assembly.status, 201);
  assert.equal(assembly.body.importJob.status, "completed");
  assert.equal(
    assembly.body.importJob.diagnostics.some(
      diagnostic => diagnostic.severity === "error"
    ),
    false
  );
  const contentReleaseId = assembly.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);

  const releaseDetail = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            unitEntries: Array<{ unitKey: string; playerKey?: string }>;
          }>;
          playerEntries?: Array<{ playerKey: string }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`
  );
  const snapshot =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
  assert.equal(
    snapshot.bookletEntries.find(booklet => booklet.bookletKey === bookletKey)
      ?.unitEntries.find(unit => unit.unitKey === unitKey)?.playerKey,
    playerKey
  );
  assert.equal(snapshot.playerEntries?.[0]?.playerKey, playerKey);
}
