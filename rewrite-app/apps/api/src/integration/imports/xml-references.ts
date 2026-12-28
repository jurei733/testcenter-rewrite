import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { deflateRawSync } from "node:zlib";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import { encodeUtf7XmlFixture } from "../fixtures/encodings.js";
import { type ZipFixtureEntry, zipFixtureCrc32, createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";
import { createVeronaPlayerMetadataV2 } from "../fixtures/verona.js";

export async function checkZipUnitDefinitions(
  { baseUrl, requestJson }: Pick<IntegrationHttp, "baseUrl" | "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-zip-testcenter-definition";
  const workspaceKey = "integration-workspace-zip-testcenter-definition";
  const expectedResourceContent =
    'This content was fetched dynamically by the player via directDownloadUrl from resource-package "sample_resource_package".\n';
  const expectedResourceBytes = Buffer.from(expectedResourceContent, "utf8");

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const originalResourcePackage = Buffer.from(
    readFileSync(
      resolve(
        originalTestcenterCorpusRoot,
        "resources/sample_resource_package.itcr.zip.base64"
      ),
      "utf8"
    ).trim(),
    "base64"
  );

  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <resources>
            <resource identifier="BOOKLET.SAMPLE-1" href="booklets/Booklet.xml">
              <dependency identifierref="UNIT.SAMPLE" />
              <dependency identifierref="UNIT.INLINE" />
            </resource>
            <resource identifier="UNIT.SAMPLE" href="units/UNIT.SAMPLE.xml" />
            <resource identifier="UNIT.INLINE" href="units/UNIT.INLINE.xml" />
            <resource identifier="verona-player-simple@6.0" href="players/simple.html" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/Booklet.xml",
      content: `
        <Booklet>
          <Metadata>
            <Id>BOOKLET.SAMPLE-1</Id>
            <Label>Sample booklet</Label>
          </Metadata>
          <BookletConfig>
            <Config key="force_response_complete">ON</Config>
            <Config key="browserBehaviour">preventNav</Config>
            <Config key="allow_player_to_terminate_test">LAST_UNIT</Config>
            <Config key="pagingMode">concat-scroll</Config>
            <Config key="logPolicy">debug</Config>
            <Config key="restore_current_page_on_return">ON</Config>
          </BookletConfig>
          <Units>
            <Unit id="UNIT.SAMPLE" label="Referenced definition unit" />
            <Unit id="UNIT.INLINE" label="Inline definition unit" />
          </Units>
        </Booklet>
      `
    },
    {
      fileName: "export/units/UNIT.SAMPLE.xml",
      content: `
        <Unit xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
              xsi:noNamespaceSchemaLocation="https://raw.githubusercontent.com/iqb-berlin/testcenter/17.6.0/definitions/vo_Unit.xsd">
          <Metadata>
            <Id>UNIT.SAMPLE</Id>
            <Label>A sample unit</Label>
            <Description>Original Unit Description</Description>
          </Metadata>
          <DefinitionRef player="verona-player-simple@6.0">assets/SAMPLE_UNITCONTENTS.HTM</DefinitionRef>
          <Dependencies><File for="player">sample_resource_package.itcr.zip</File></Dependencies>
        </Unit>
      `
    },
    {
      fileName: "export/units/assets/SAMPLE_UNITCONTENTS.HTM",
      content: "<main><p>Loaded original Testcenter definition payload.</p></main>"
    },
    {
      fileName: "export/units/UNIT.INLINE.xml",
      content: `
        <Unit xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
              xsi:noNamespaceSchemaLocation="https://raw.githubusercontent.com/iqb-berlin/testcenter/17.6.0/definitions/vo_Unit.xsd">
          <Metadata>
            <Id>UNIT.INLINE</Id>
            <Label>Inline Unit</Label>
          </Metadata>
          <Definition player="verona-player-simple@6.0"><![CDATA[
            <section>Loaded inline Testcenter definition payload.</section>
          ]]></Definition>
        </Unit>
      `
    },
    {
      fileName: "export/players/simple.html",
      content: `<!doctype html><script type="application/ld+json">${createVeronaPlayerMetadataV2()}</script><main>Player</main>`
    },
    {
      fileName: "export/resources/sample_resource_package.itcr.zip",
      content: "",
      compressionMethod: 0,
      compressedContent: originalResourcePackage,
      uncompressedSize: originalResourcePackage.length,
      checksum: zipFixtureCrc32(originalResourcePackage)
    }
  ]);

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "testcenter-definition-export.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });

  const importResult = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "completed");
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
  assert.ok(importResult.body.stagedContentRelease?.contentReleaseId);

  const contentRelease = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          playerEntries?: Array<{ playerKey: string; html: string }>;
          resourceEntries?: Array<{
            resourcePath: string;
            mediaType: string;
            dataBase64: string;
          }>;
          bookletEntries: Array<{
            bookletKey: string;
            displayLabel: string;
            policy?: {
              navigation: {
                requireResponseComplete: string;
                playerEnd: string;
              };
              player: {
                pagingMode: string;
                logPolicy: string;
                restoreCurrentPageOnReturn: boolean;
                pageNavigation: {
                  labelMode: string;
                  controlsHidden: boolean;
                };
              };
            };
            unitEntries: Array<{
              unitKey: string;
              displayLabel: string;
              description?: string;
              content?: string;
              playerKey?: string;
              unitDefinition?: string;
              unitDefinitionType?: string;
            }>;
          }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}`
  );

  assert.equal(contentRelease.status, 200);
  const runtimeSnapshot =
    contentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
  assert.deepEqual(runtimeSnapshot.bookletEntries[0]?.policy?.navigation, {
    requirePresentationComplete: "off",
    requireResponseComplete: "forward",
    browserNavigation: "prevent",
    unitMenuEnabled: false,
    unitControls: "both",
    unitLabel: "index",
    unitListEnabled: false,
    backwardButton: "hidden",
    forwardButton: "hidden",
    playerEnd: "last_unit"
  });
  assert.deepEqual(runtimeSnapshot.bookletEntries[0]?.policy?.player, {
    loadingMode: "lazy",
    logPolicy: "debug",
    pagingMode: "concat-scroll",
    restoreCurrentPageOnReturn: true,
    pageNavigation: { labelMode: "index", controlsHidden: false }
  });
  assert.deepEqual(
    {
      ...runtimeSnapshot,
      bookletEntries: runtimeSnapshot.bookletEntries.map(
        ({ policy: _policy, ...bookletEntry }) => bookletEntry
      )
    },
    {
      bookletEntries: [
        {
          bookletKey: "BOOKLET.SAMPLE-1",
          displayLabel: "Sample booklet",
          unitEntries: [
            {
              unitKey: "UNIT.SAMPLE",
              displayLabel: "Referenced definition unit",
              description: "Original Unit Description",
              content: "Loaded original Testcenter definition payload.",
              playerKey: "verona-player-simple@6.0",
              unitDefinition:
                "<main><p>Loaded original Testcenter definition payload.</p></main>",
              unitDefinitionType: "verona-player-simple@6.0"
            },
            {
              unitKey: "UNIT.INLINE",
              displayLabel: "Inline definition unit",
              description: "Inline Unit",
              content: "Loaded inline Testcenter definition payload.",
              playerKey: "verona-player-simple@6.0",
              unitDefinition:
                "<section>Loaded inline Testcenter definition payload.</section>",
              unitDefinitionType: "verona-player-simple@6.0"
            }
          ]
        }
      ],
      playerEntries: [
        {
          playerKey: "verona-player-simple@6.0",
          html: `<!doctype html><script type="application/ld+json">${createVeronaPlayerMetadataV2()}</script><main>Player</main>`
        }
      ],
      resourceEntries: [
        {
          resourcePath: "sample_resource_package/file.text",
          mediaType: "text/plain; charset=utf-8",
          dataBase64: expectedResourceBytes.toString("base64")
        }
      ]
    }
  );

  const activation = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activation.status, 200);
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "resource-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson(
    `/api/v1/participant/sessions/${participantSessionId}/resume`,
    { method: "POST", body: { bookletKey: "BOOKLET.SAMPLE-1" } }
  );
  assert.equal(resume.status, 200);
  const currentState = await requestJson<{
    currentRunState: { resourceBasePath?: string };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.match(currentState.body.currentRunState.resourceBasePath ?? "",
    new RegExp(`^/api/v1/participant/sessions/${participantSessionId}/resources/\\.access/r1\\.[A-Za-z0-9_-]{43}$`));
  const resourceUrl =
    `${baseUrl}${currentState.body.currentRunState.resourceBasePath}/sample_resource_package/file.text`;
  const resourcePreflightResponse = await fetch(resourceUrl, {
    method: "OPTIONS",
    headers: {
      origin: "null",
      "access-control-request-method": "GET",
      "access-control-request-headers": "range"
    }
  });
  assert.equal(resourcePreflightResponse.status, 204);
  assert.equal(
    resourcePreflightResponse.headers.get("access-control-allow-origin"),
    "*"
  );
  assert.equal(
    resourcePreflightResponse.headers.get("access-control-allow-methods"),
    "GET, HEAD, OPTIONS"
  );
  assert.equal(
    resourcePreflightResponse.headers.get("access-control-allow-headers"),
    "range"
  );
  assert.equal(
    resourcePreflightResponse.headers.get("access-control-max-age"),
    "600"
  );
  const resourceResponse = await fetch(resourceUrl);
  assert.equal(resourceResponse.status, 200);
  assert.equal(resourceResponse.headers.get("cache-control"), "private, no-store");
  assert.match(resourceResponse.headers.get("content-type") ?? "", /^text\/plain/);
  assert.equal(resourceResponse.headers.get("access-control-allow-origin"), "*");
  assert.equal(resourceResponse.headers.get("accept-ranges"), "bytes");
  assert.equal(resourceResponse.headers.get("x-frame-options"), null);
  assert.equal(
    resourceResponse.headers.get("x-content-type-options"),
    "nosniff"
  );
  assert.equal(resourceResponse.headers.get("referrer-policy"), "no-referrer");
  assert.equal(
    resourceResponse.headers.get("access-control-expose-headers"),
    "accept-ranges, content-length, content-range"
  );
  assert.equal(
    resourceResponse.headers.get("content-length"),
    String(expectedResourceBytes.byteLength)
  );
  assert.equal(await resourceResponse.text(), expectedResourceContent);

  const fixedRangeResponse = await fetch(resourceUrl, {
    headers: { range: "bytes=5-19" }
  });
  assert.equal(fixedRangeResponse.status, 206);
  assert.equal(fixedRangeResponse.headers.get("cache-control"), "private, no-store");
  assert.equal(fixedRangeResponse.headers.get("x-frame-options"), null);
  assert.equal(
    fixedRangeResponse.headers.get("content-range"),
    `bytes 5-19/${expectedResourceBytes.byteLength}`
  );
  assert.equal(fixedRangeResponse.headers.get("content-length"), "15");
  assert.deepEqual(
    Buffer.from(await fixedRangeResponse.arrayBuffer()),
    expectedResourceBytes.subarray(5, 20)
  );

  const openRangeStart = expectedResourceBytes.byteLength - 9;
  const openRangeResponse = await fetch(resourceUrl, {
    headers: { range: `bytes=${openRangeStart}-` }
  });
  assert.equal(openRangeResponse.status, 206);
  assert.equal(
    openRangeResponse.headers.get("content-range"),
    `bytes ${openRangeStart}-${expectedResourceBytes.byteLength - 1}/${expectedResourceBytes.byteLength}`
  );
  assert.deepEqual(
    Buffer.from(await openRangeResponse.arrayBuffer()),
    expectedResourceBytes.subarray(openRangeStart)
  );

  const suffixRangeResponse = await fetch(resourceUrl, {
    headers: { range: "bytes=-7" }
  });
  assert.equal(suffixRangeResponse.status, 206);
  assert.deepEqual(
    Buffer.from(await suffixRangeResponse.arrayBuffer()),
    expectedResourceBytes.subarray(-7)
  );

  const rangeHeadResponse = await fetch(resourceUrl, {
    method: "HEAD",
    headers: { range: "bytes=0-3" }
  });
  assert.equal(rangeHeadResponse.status, 206);
  assert.equal(rangeHeadResponse.headers.get("cache-control"), "private, no-store");
  assert.equal(rangeHeadResponse.headers.get("content-length"), "4");
  assert.equal(await rangeHeadResponse.text(), "");

  const unsatisfiedRangeResponse = await fetch(resourceUrl, {
    headers: { range: `bytes=${expectedResourceBytes.byteLength}-` }
  });
  assert.equal(unsatisfiedRangeResponse.status, 416);
  assert.equal(unsatisfiedRangeResponse.headers.get("cache-control"), "private, no-store");
  assert.equal(
    unsatisfiedRangeResponse.headers.get("content-range"),
    `bytes */${expectedResourceBytes.byteLength}`
  );
  assert.equal(await unsatisfiedRangeResponse.text(), "");

  const multipleRangeResponse = await fetch(resourceUrl, {
    headers: { range: "bytes=0-1,4-5" }
  });
  assert.equal(multipleRangeResponse.status, 206);
  assert.equal(multipleRangeResponse.headers.get("cache-control"), "private, no-store");
  const multipleRangeContentType =
    multipleRangeResponse.headers.get("content-type") ?? "";
  const multipleRangeBoundary =
    /^multipart\/byteranges; boundary=(.+)$/i.exec(multipleRangeContentType)?.[1];
  assert.ok(multipleRangeBoundary);
  assert.equal(multipleRangeResponse.headers.get("content-range"), null);
  const multipleRangeBody = Buffer.from(
    await multipleRangeResponse.arrayBuffer()
  );
  assert.equal(
    multipleRangeResponse.headers.get("content-length"),
    String(multipleRangeBody.byteLength)
  );
  assert.deepEqual(
    multipleRangeBody,
    Buffer.concat([
      Buffer.from(
        `--${multipleRangeBoundary}\r\n` +
          "Content-Type: text/plain; charset=utf-8\r\n" +
          `Content-Range: bytes 0-1/${expectedResourceBytes.byteLength}\r\n\r\n`
      ),
      expectedResourceBytes.subarray(0, 2),
      Buffer.from("\r\n"),
      Buffer.from(
        `--${multipleRangeBoundary}\r\n` +
          "Content-Type: text/plain; charset=utf-8\r\n" +
          `Content-Range: bytes 4-5/${expectedResourceBytes.byteLength}\r\n\r\n`
      ),
      expectedResourceBytes.subarray(4, 6),
      Buffer.from(`\r\n--${multipleRangeBoundary}--\r\n`)
    ])
  );

  const mixedRangeResponse = await fetch(resourceUrl, {
    headers: {
      range: `bytes=${expectedResourceBytes.byteLength}-,7-9`
    }
  });
  assert.equal(mixedRangeResponse.status, 206);
  assert.equal(
    mixedRangeResponse.headers.get("content-range"),
    `bytes 7-9/${expectedResourceBytes.byteLength}`
  );
  assert.deepEqual(
    Buffer.from(await mixedRangeResponse.arrayBuffer()),
    expectedResourceBytes.subarray(7, 10)
  );

  const multipleRangeHeadResponse = await fetch(resourceUrl, {
    method: "HEAD",
    headers: { range: "bytes=0-1,4-5" }
  });
  assert.equal(multipleRangeHeadResponse.status, 206);
  assert.match(
    multipleRangeHeadResponse.headers.get("content-type") ?? "",
    /^multipart\/byteranges; boundary=/i
  );
  assert.ok(Number(multipleRangeHeadResponse.headers.get("content-length")) > 0);
  assert.equal(await multipleRangeHeadResponse.text(), "");

  const excessiveRangeResponse = await fetch(resourceUrl, {
    headers: {
      range: `bytes=${Array.from({ length: 17 }, (_, index) => `${index}-${index}`).join(",")}`
    }
  });
  assert.equal(excessiveRangeResponse.status, 416);
  assert.equal(
    excessiveRangeResponse.headers.get("content-range"),
    `bytes */${expectedResourceBytes.byteLength}`
  );
  const missingResource = await requestJson<{ error: string }>(
    `/api/v1/participant/sessions/${participantSessionId}/resources/sample_resource_package/missing.text`
  );
  assert.equal(missingResource.status, 404);
  assert.equal(missingResource.body.error, "participant_resource_not_found");
  const unsafeResourcePath = await requestJson<{ error: string }>(
    `/api/v1/participant/sessions/${participantSessionId}/resources/%2e%2e%2fsecret.txt`
  );
  assert.equal(unsafeResourcePath.status, 400);
  assert.equal(unsafeResourcePath.body.error, "participant_resource_path_invalid");
}

export async function checkUnitCrossFileReferences(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-unit-cross-references";
  const workspaceKey = "integration-workspace-unit-cross-references";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const baseEntries = [
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <resources>
            <resource identifier="BOOKLET.CROSS" href="booklets/booklet.xml" />
            <resource identifier="UNIT.CROSS" href="units/unit.xml" />
            <resource identifier="cross-player@6.0" href="players/cross-player.html" />
            <resource identifier="../definitions/unit.voud" href="definitions/unit.voud" />
            <resource identifier="UNIT.CROSS.VARIABLES" href="variables/unit.variables.json" />
            <resource identifier="runtime-assets.bin" href="resources/runtime-assets.bin" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/booklet.xml",
      content: `
        <Booklet>
          <Metadata><Id>BOOKLET.CROSS</Id><Label>Cross-file booklet</Label></Metadata>
          <Units><Unit id="UNIT.CROSS" label="Cross-file unit" /></Units>
        </Booklet>
      `
    },
    {
      fileName: "export/units/unit.xml",
      content: `
        <Unit xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
              xsi:noNamespaceSchemaLocation="https://raw.githubusercontent.com/iqb-berlin/testcenter/17.6.0/definitions/vo_Unit.xsd">
          <Metadata><Id>UNIT.CROSS</Id><Label>Cross-file unit</Label></Metadata>
          <DefinitionRef player="cross-player@6.0">../definitions/unit.voud</DefinitionRef>
          <VariablesRef>UNIT.CROSS.VARIABLES</VariablesRef>
          <Dependencies><File for="player">runtime-assets.bin</File></Dependencies>
        </Unit>
      `
    },
    {
      fileName: "export/definitions/unit.voud",
      content: "<section>Cross-file unit definition</section>"
    },
    {
      fileName: "export/players/cross-player.html",
      content: `<!doctype html><script type="application/ld+json">${createVeronaPlayerMetadataV2({ id: "cross-player" })}</script><main>Cross player</main>`
    },
    {
      fileName: "export/variables/unit.variables.json",
      content:
        '{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object"}'
    },
    {
      fileName: "export/resources/runtime-assets.bin",
      content: "bounded player resource"
    }
  ];
  const cases: Array<{
    fileName: string;
    omittedEntry?: string;
    diagnosticCode?: string;
  }> = [
    { fileName: "unit-cross-references-valid.zip" },
    {
      fileName: "unit-cross-reference-missing-definition.zip",
      omittedEntry: "export/definitions/unit.voud",
      diagnosticCode: "source_document_unit_definition_missing"
    },
    {
      fileName: "unit-cross-reference-missing-player.zip",
      omittedEntry: "export/players/cross-player.html",
      diagnosticCode: "source_document_unit_player_missing"
    },
    {
      fileName: "unit-cross-reference-missing-resource.zip",
      omittedEntry: "export/resources/runtime-assets.bin",
      diagnosticCode: "source_document_unit_player_resource_missing"
    },
    {
      fileName: "unit-cross-reference-missing-variables.zip",
      omittedEntry: "export/variables/unit.variables.json",
      diagnosticCode: "source_document_unit_variables_missing"
    }
  ];

  for (const crossReferenceCase of cases) {
    const zipPayload = createZipBase64(
      baseEntries.filter(
        entry => entry.fileName !== crossReferenceCase.omittedEntry
      )
    );
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: crossReferenceCase.fileName,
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
      body: {
        sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
      }
    });

    if (!crossReferenceCase.diagnosticCode) {
      assert.equal(importResult.body.importJob.status, "completed");
      assert.ok(importResult.body.stagedContentRelease);
      continue;
    }
    assert.equal(importResult.body.importJob.status, "completed");
    assert.equal(importResult.body.stagedContentRelease, null);
    assert.equal(
      importResult.body.importJob.diagnostics.some(
        diagnostic => diagnostic.code === crossReferenceCase.diagnosticCode
      ),
      true,
      crossReferenceCase.fileName
    );
    assert.equal(
      importResult.body.importJob.diagnostics.some(
        diagnostic =>
          diagnostic.code === "source_document_booklet_unit_missing"
      ),
      true,
      crossReferenceCase.fileName
    );
    assert.equal(
      importResult.body.importJob.diagnostics.every(
        diagnostic => diagnostic.severity === "warning"
      ),
      true,
      crossReferenceCase.fileName
    );
  }

  const oversizedDefinitionZip = createZipBase64(
    baseEntries.map(entry =>
      entry.fileName === "export/definitions/unit.voud"
        ? {
            ...entry,
            compressionMethod: 8 as const,
            compressedContent: deflateRawSync(Buffer.from("{}", "utf8")),
            uncompressedSize: 20 * 1024 * 1024 + 1
          }
        : entry
    )
  );
  const oversizedDefinitionSource = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "unit-cross-reference-oversized-definition.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${oversizedDefinitionZip}`
    }
  });
  const oversizedDefinitionImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId:
        oversizedDefinitionSource.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(oversizedDefinitionImport.body.importJob.status, "failed");
  assert.equal(oversizedDefinitionImport.body.stagedContentRelease, null);
  assert.equal(
    oversizedDefinitionImport.body.importJob.diagnostics.some(
      diagnostic =>
        diagnostic.code === "source_document_unit_definition_unreadable"
    ),
    true
  );
}

export async function checkSchemaDeclaredDependencies(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-booklet-unit-dependencies";
  const workspaceKey = "integration-workspace-booklet-unit-dependencies";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const createSourcePackage = async (input: {
    fileName: string;
    mediaType: string;
    sourceDocument: string;
  }): Promise<string> => {
    const response = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: input
    });
    assert.equal(response.status, 201);
    return response.body.sourcePackage.sourcePackageId;
  };
  const importSourcePackage = (sourcePackageId: string) =>
    requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: { contentReleaseId: string } | null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId }
    });

  const bookletId = "BOOKLET.STRICT-UNITS";
  const unitId = "UNIT.STRICT-DEPENDENCY";
  const schemaDeclaredBooklet = `
    <Booklet xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
      xsi:noNamespaceSchemaLocation="https://raw.githubusercontent.com/iqb-berlin/testcenter/17.6.0/definitions/vo_Booklet.xsd">
      <Metadata><Id>${bookletId}</Id><Label>Strict Unit Booklet</Label></Metadata>
      <Units><Unit id="${unitId}" label="Strict Unit" /></Units>
    </Booklet>
  `;
  const bookletSourcePackageId = await createSourcePackage({
    fileName: "Booklet-strict-units.xml",
    mediaType: "application/xml",
    sourceDocument: schemaDeclaredBooklet
  });
  const missingLooseUnit = await importSourcePackage(bookletSourcePackageId);
  assert.equal(missingLooseUnit.body.importJob.status, "failed");
  assert.equal(missingLooseUnit.body.stagedContentRelease, null);
  assert.equal(
    missingLooseUnit.body.importJob.diagnostics.some(
      diagnostic => diagnostic.code === "source_document_booklet_unit_missing"
    ),
    true
  );

  await createSourcePackage({
    fileName: "Unit-strict-dependency.xml",
    mediaType: "application/xml",
    sourceDocument: `
      <Unit>
        <Metadata><Id>${unitId}</Id><Label>Strict Unit</Label></Metadata>
        <Definition player="">Strict dependency content</Definition>
      </Unit>
    `
  });
  const resolvedLooseUnit = await importSourcePackage(bookletSourcePackageId);
  assert.equal(resolvedLooseUnit.body.importJob.status, "completed");
  assert.ok(resolvedLooseUnit.body.stagedContentRelease);

  const zipBookletId = "BOOKLET.STRICT-ZIP";
  const zipUnitId = "UNIT.STRICT-ZIP-MISSING";
  const incompleteZip = createZipBase64([
    {
      fileName: "imsmanifest.xml",
      content: `
        <manifest>
          <resources>
            <resource identifier="${zipBookletId}" href="booklet.xml" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "booklet.xml",
      content: schemaDeclaredBooklet
        .replace(bookletId, zipBookletId)
        .replace(unitId, zipUnitId)
    }
  ]);
  const incompleteZipSourcePackageId = await createSourcePackage({
    fileName: "booklet-strict-units-incomplete.zip",
    mediaType: "application/zip",
    sourceDocument: `data:application/zip;base64,${incompleteZip}`
  });
  const missingZipUnit = await importSourcePackage(incompleteZipSourcePackageId);
  assert.equal(missingZipUnit.body.importJob.status, "failed");
  assert.equal(missingZipUnit.body.stagedContentRelease, null);
  assert.equal(
    missingZipUnit.body.importJob.diagnostics.some(
      diagnostic => diagnostic.code === "source_document_booklet_unit_missing"
    ),
    true
  );

  const shellBookletId = "BOOKLET.LEGACY-SHELL";
  const shellSourcePackageId = await createSourcePackage({
    fileName: "Booklet-legacy-shell.xml",
    mediaType: "application/xml",
    sourceDocument: `
      <Booklet>
        <Metadata><Id>${shellBookletId}</Id><Label>Legacy Shell</Label></Metadata>
        <Units><Unit id="UNIT.LEGACY-SHELL" label="Legacy Unit Shell" /></Units>
      </Booklet>
    `
  });
  const acceptedLegacyShell = await importSourcePackage(shellSourcePackageId);
  assert.equal(acceptedLegacyShell.body.importJob.status, "completed");
  assert.ok(acceptedLegacyShell.body.stagedContentRelease);
}

export async function checkIsolatedZipErrors(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-partial-zip-import";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });

  const validUnit = (unitId: string, label: string): string => `
    <Unit>
      <Metadata><Id>${unitId}</Id><Label>${label}</Label></Metadata>
      <Definition player="">${label} content</Definition>
    </Unit>
  `;
  const validBooklet = (
    bookletId: string,
    unitId: string,
    label: string
  ): string => `
    <Booklet>
      <Metadata><Id>${bookletId}</Id><Label>${label}</Label></Metadata>
      <Units><Unit id="${unitId}" label="${label} unit" /></Units>
    </Booklet>
  `;
  const validRoster = (
    bookletId: string,
    groupId: string,
    loginName: string
  ): string => `
    <Testtakers>
      <Metadata><Description>Partial ZIP fixture</Description></Metadata>
      <Group id="${groupId}" label="Partial ZIP group">
        <Login name="${loginName}" mode="run-review">
          <Booklet>${bookletId}</Booklet>
        </Login>
      </Group>
    </Testtakers>
  `;
  const importArchive = async (
    workspaceKey: string,
    fileName: string,
    entries: ZipFixtureEntry[]
  ) => {
    await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
      method: "POST",
      body: { workspaceKey, displayName: workspaceKey }
    });
    const upload = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
      {
        method: "POST",
        body: {
          fileName,
          mediaType: "application/zip",
          sourceDocument: `data:application/zip;base64,${createZipBase64(entries)}`
        }
      }
    );
    assert.equal(upload.status, 201);
    return requestJson<{
      importJob: {
        status: string;
        diagnostics: Array<{
          severity: string;
          code: string;
          message: string;
        }>;
      };
      stagedContentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            displayLabel: string;
            unitEntries: Array<{ unitKey: string; unitDefinition?: string }>;
          }>;
        };
      } | null;
      participantRosterImport?: { importedCount: number; updatedCount: number };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId: upload.body.sourcePackage.sourcePackageId }
    });
  };
  const acceptedPathsFor = async (workspaceKey: string): Promise<string[]> => {
    const activities = await requestJson<{
      items: Array<{
        activityEvent: { details: { acceptedZipEntryPaths?: string[] } };
      }>;
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
        "/activity-events?eventType=import_job_completed&limit=1"
    );
    return activities.body.items[0]?.activityEvent.details
      .acceptedZipEntryPaths ?? [];
  };

  const invalidUnitResult = await importArchive(
    "integration-workspace-partial-zip-unit",
    "invalid-unit-graph.zip",
    [
      {
        fileName: "valid_testtakers.xml",
        content: validRoster(
          "BOOKLET.PARTIAL-UNIT",
          "group-partial-unit",
          "login-partial-unit"
        )
      },
      {
        fileName: "valid_booklet.xml",
        content: validBooklet(
          "BOOKLET.PARTIAL-UNIT",
          "UNIT.PARTIAL-INVALID",
          "Invalid Unit Graph"
        )
      },
      { fileName: "P.html", content: "independent resource" },
      { fileName: "invalid_unit.xml", content: "INVALID" }
    ]
  );
  assert.equal(invalidUnitResult.status, 201);
  assert.equal(invalidUnitResult.body.importJob.status, "completed");
  assert.equal(invalidUnitResult.body.stagedContentRelease, null);
  assert.equal(invalidUnitResult.body.participantRosterImport, undefined);
  assert.deepEqual(
    invalidUnitResult.body.importJob.diagnostics.map(diagnostic => [
      diagnostic.severity,
      diagnostic.code
    ]),
    [
      ["warning", "source_document_xml_malformed"],
      ["warning", "source_document_booklet_unit_missing"],
      ["warning", "source_document_testtakers_booklet_missing"]
    ]
  );
  assert.match(
    invalidUnitResult.body.importJob.diagnostics[0]?.message ?? "",
    /invalid_unit\.xml/
  );
  assert.match(
    invalidUnitResult.body.importJob.diagnostics[1]?.message ?? "",
    /valid_booklet\.xml.*UNIT\.PARTIAL-INVALID/
  );
  assert.match(
    invalidUnitResult.body.importJob.diagnostics[2]?.message ?? "",
    /valid_testtakers\.xml.*BOOKLET\.PARTIAL-UNIT/
  );
  assert.deepEqual(
    await acceptedPathsFor("integration-workspace-partial-zip-unit"),
    ["P.html"]
  );

  const invalidBookletResult = await importArchive(
    "integration-workspace-partial-zip-booklet",
    "invalid-booklet-graph.zip",
    [
      {
        fileName: "valid_testtakers.xml",
        content: validRoster(
          "BOOKLET.PARTIAL-INVALID",
          "group-partial-booklet",
          "login-partial-booklet"
        )
      },
      { fileName: "invalid_booklet.xml", content: "INVALID" },
      { fileName: "P.html", content: "independent resource" },
      {
        fileName: "valid_unit.xml",
        content: validUnit("UNIT.PARTIAL-VALID", "Valid independent Unit")
      }
    ]
  );
  assert.equal(invalidBookletResult.status, 201);
  assert.equal(invalidBookletResult.body.importJob.status, "completed");
  assert.equal(invalidBookletResult.body.stagedContentRelease, null);
  assert.equal(invalidBookletResult.body.participantRosterImport, undefined);
  assert.deepEqual(
    invalidBookletResult.body.importJob.diagnostics.map(diagnostic => [
      diagnostic.severity,
      diagnostic.code
    ]),
    [
      ["warning", "source_document_xml_malformed"],
      ["warning", "source_document_testtakers_booklet_missing"]
    ]
  );
  assert.deepEqual(
    await acceptedPathsFor("integration-workspace-partial-zip-booklet"),
    ["P.html", "valid_unit.xml"]
  );

  const nestedResult = await importArchive(
    "integration-workspace-partial-zip-nested",
    "nested-sibling-graph.zip",
    [
      {
        fileName: "valid_testtakers.xml",
        content: validRoster(
          "BOOKLET.PARTIAL-NESTED",
          "group-partial-nested",
          "login-partial-nested"
        )
      },
      {
        fileName: "valid_booklet.xml",
        content: validBooklet(
          "BOOKLET.PARTIAL-NESTED",
          "UNIT.PARTIAL-NESTED",
          "Nested Valid Graph"
        )
      },
      { fileName: "RESOURCE/P.html", content: "nested resource" },
      { fileName: "whatever/somestuff/invalid_unit.xml", content: "INVALID" },
      {
        fileName: "whatever/somestuff/valid_unit.xml",
        content: validUnit("UNIT.PARTIAL-NESTED", "Nested Valid Unit")
      }
    ]
  );
  assert.equal(nestedResult.status, 201);
  assert.equal(nestedResult.body.importJob.status, "completed");
  assert.deepEqual(
    nestedResult.body.importJob.diagnostics.map(diagnostic => [
      diagnostic.severity,
      diagnostic.code
    ]),
    [["warning", "source_document_xml_malformed"]]
  );
  assert.deepEqual(
    nestedResult.body.stagedContentRelease?.runtimeSnapshot.bookletEntries.map(
      booklet => ({
        bookletKey: booklet.bookletKey,
        unitKeys: booklet.unitEntries.map(unit => unit.unitKey)
      })
    ),
    [
      {
        bookletKey: "BOOKLET.PARTIAL-NESTED",
        unitKeys: ["UNIT.PARTIAL-NESTED"]
      }
    ]
  );
  assert.deepEqual(nestedResult.body.participantRosterImport, {
    importedCount: 1,
    updatedCount: 0,
    sourceFileNames: ["valid_testtakers.xml"],
    operationalLoginCandidateCount: 0
  });
  assert.deepEqual(
    await acceptedPathsFor("integration-workspace-partial-zip-nested"),
    [
      "valid_testtakers.xml",
      "valid_booklet.xml",
      "RESOURCE/P.html",
      "whatever/somestuff/valid_unit.xml"
    ]
  );

  const invalidUtf8UnitSource = validUnit(
    "UNIT.PARTIAL-INVALID-BYTES",
    "Invalid byte Unit"
  );
  const invalidUtf8UnitMarker = "Invalid byte Unit";
  const invalidUtf8UnitMarkerOffset = invalidUtf8UnitSource.indexOf(
    invalidUtf8UnitMarker
  );
  assert.notEqual(invalidUtf8UnitMarkerOffset, -1);
  const invalidUtf8UnitBytes = Buffer.concat([
    Buffer.from(
      invalidUtf8UnitSource.slice(0, invalidUtf8UnitMarkerOffset),
      "utf8"
    ),
    Buffer.from([0xf0, 0x28, 0x8c, 0x28]),
    Buffer.from(
      invalidUtf8UnitSource.slice(
        invalidUtf8UnitMarkerOffset + invalidUtf8UnitMarker.length
      ),
      "utf8"
    )
  ]);
  for (const encoding of ["utf8", "utf7"] as const) {
    const workspace = "integration-workspace-partial-zip-invalid-bytes-" + encoding;
    const encodeSibling = (xml: string): string | Buffer => encoding === "utf7" ? encodeUtf7XmlFixture(xml) : xml;
    const invalidBytesResult = await importArchive(
      workspace,
      "invalid-byte-sibling-graph.zip",
      [
        {
          fileName: "invalid_bytes_testtakers.xml",
          content: validRoster(
            "BOOKLET.PARTIAL-INVALID-BYTES",
            "group-partial-invalid-bytes-" + encoding,
            "login-partial-invalid-bytes-" + encoding
          )
        },
        {
          fileName: "invalid_bytes_booklet.xml",
          content: validBooklet(
            "BOOKLET.PARTIAL-INVALID-BYTES",
            "UNIT.PARTIAL-INVALID-BYTES",
            "Invalid Byte Graph"
          )
        },
        { fileName: "invalid_bytes_unit.xml", content: encoding === "utf7"
          ? Buffer.from('<?xml version="1.0" encoding="UTF-7"?>' + validUnit("UNIT.PARTIAL-INVALID-BYTES", "+AOQ/-"), "ascii")
          : invalidUtf8UnitBytes },
        {
          fileName: "valid_sibling_testtakers.xml",
          content: encodeSibling(validRoster(
            "BOOKLET.PARTIAL-VALID-BYTES",
            "group-partial-valid-bytes-" + encoding,
            "login-partial-valid-bytes-" + encoding
          ))
        },
        {
          fileName: "valid_sibling_booklet.xml",
          content: encodeSibling(validBooklet(
            "BOOKLET.PARTIAL-VALID-BYTES",
            "UNIT.PARTIAL-VALID-BYTES",
            "Valid Byte Sibling �"
          ))
        },
        {
          fileName: "valid_sibling_unit.xml",
          content: encodeSibling(validUnit(
            "UNIT.PARTIAL-VALID-BYTES",
            "Valid Byte Sibling Unit �"
          ))
        }
      ]
    );
    assert.equal(invalidBytesResult.status, 201);
    assert.equal(invalidBytesResult.body.importJob.status, "completed");
    assert.deepEqual(
      invalidBytesResult.body.importJob.diagnostics.map(diagnostic => [
        diagnostic.severity,
        diagnostic.code
      ]),
      [
        ["warning", "source_document_xml_encoding_invalid_bytes"],
        ["warning", "source_document_booklet_unit_missing"],
        ["warning", "source_document_testtakers_booklet_missing"]
      ]
    );
    assert.deepEqual(
      invalidBytesResult.body.stagedContentRelease?.runtimeSnapshot.bookletEntries.map(
        booklet => ({
          bookletKey: booklet.bookletKey,
          unitKeys: booklet.unitEntries.map(unit => unit.unitKey)
        })
      ),
      [
        {
          bookletKey: "BOOKLET.PARTIAL-VALID-BYTES",
          unitKeys: ["UNIT.PARTIAL-VALID-BYTES"]
        }
      ]
    );
    assert.deepEqual(invalidBytesResult.body.participantRosterImport, {
      importedCount: 1,
      updatedCount: 0,
      sourceFileNames: ["valid_sibling_testtakers.xml"],
      operationalLoginCandidateCount: 0
    });
    assert.equal(invalidBytesResult.body.stagedContentRelease?.runtimeSnapshot.bookletEntries[0]?.displayLabel, "Valid Byte Sibling �");
    assert.equal(invalidBytesResult.body.stagedContentRelease?.runtimeSnapshot.bookletEntries[0]?.unitEntries[0]?.unitDefinition, "Valid Byte Sibling Unit � content");
    assert.deepEqual(
      await acceptedPathsFor(
        workspace
      ),
      [
        "valid_sibling_testtakers.xml",
        "valid_sibling_booklet.xml",
        "valid_sibling_unit.xml"
      ]
    );
  }
}
