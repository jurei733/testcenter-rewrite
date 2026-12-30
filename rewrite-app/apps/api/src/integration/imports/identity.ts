import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";

export async function checkCurrentEndToEndFixtures(
  { baseUrl, requestJson, uploadMinimalOriginalUnitDependencies }: Pick<IntegrationHttp, "baseUrl" | "requestJson" | "uploadMinimalOriginalUnitDependencies">
): Promise<void> {
  type PinnedFixture = {
    fixture: string;
    sourcePath: string;
    sha256: string;
    encoding: "base64";
  };
  type CurrentE2eFixtures = {
    sourceCommit: string;
    sourceDirectory: string;
    resource: PinnedFixture & { content: string };
    validBooklets: Array<
      PinnedFixture & {
        bookletKey: string;
        unitKeys: string[];
      }
    >;
    bookletIdentityCollision: PinnedFixture & {
      collidesWithFixture: string;
      bookletKey: string;
      diagnosticCode: string;
    };
    roster: PinnedFixture & {
      participantLoginKeys: string[];
      operationalLoginKeys: string[];
    };
    invalidXml: Array<
      PinnedFixture & {
        kind: "source-package" | "participant-roster";
        diagnosticCode: string;
      }
    >;
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { currentE2eFixtures: CurrentE2eFixtures };
  const current = corpus.currentE2eFixtures;
  assert.equal(
    current.sourceCommit,
    "a5a6d25a72990d667300804c337cc5b500b01d2f"
  );
  const readFixture = (fixture: PinnedFixture): Buffer => {
    const fixtureBuffer = Buffer.from(
      readFileSync(
        resolve(originalTestcenterCorpusRoot, fixture.fixture),
        "utf8"
      ),
      "base64"
    );
    assert.equal(
      createHash("sha256").update(fixtureBuffer).digest("hex"),
      fixture.sha256,
      fixture.sourcePath
    );
    return fixtureBuffer;
  };
  const tenantKey = "integration-tenant-current-e2e-fixtures";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });

  for (const [bookletIndex, bookletFixture] of current.validBooklets.entries()) {
    const workspaceKey = `integration-workspace-current-e2e-booklet-${bookletIndex + 1}`;
    const workspace = await requestJson(
      `/api/v1/tenants/${tenantKey}/workspaces`,
      {
        method: "POST",
        body: { workspaceKey, displayName: workspaceKey }
      }
    );
    assert.equal(workspace.status, 201, bookletFixture.sourcePath);
    const bookletXml = readFixture(bookletFixture).toString("utf8");
    const referencedUnitIds = [
      ...new Set(
        [...bookletXml.matchAll(/<Unit\b[^>]*\bid\s*=\s*"([^"]+)"/g)]
          .map(match => match[1]?.trim() ?? "")
          .filter(Boolean)
      )
    ];
    await uploadMinimalOriginalUnitDependencies(
      tenantKey,
      workspaceKey,
      referencedUnitIds
    );
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: bookletFixture.sourcePath.split("/").at(-1),
        mediaType: "application/xml",
        sourceDocument: bookletXml
      }
    });
    assert.equal(sourcePackage.status, 201, bookletFixture.sourcePath);
    const importResult = await requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            unitEntries: Array<{ unitKey: string }>;
          }>;
        };
      } | null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
    });
    assert.equal(importResult.status, 201, bookletFixture.sourcePath);
    assert.equal(
      importResult.body.importJob.status,
      "completed",
      `${bookletFixture.sourcePath}: ${JSON.stringify(importResult.body.importJob.diagnostics)}`
    );
    const importedBooklet =
      importResult.body.stagedContentRelease?.runtimeSnapshot.bookletEntries.find(
        booklet => booklet.bookletKey === bookletFixture.bookletKey
      );
    assert.ok(importedBooklet, bookletFixture.sourcePath);
    assert.deepEqual(
      importedBooklet.unitEntries.map(unit => unit.unitKey),
      bookletFixture.unitKeys,
      bookletFixture.sourcePath
    );
  }

  const rosterWorkspaceKey = "integration-workspace-current-e2e-roster";
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey: rosterWorkspaceKey, displayName: rosterWorkspaceKey }
  });
  const rosterImport = await requestJson<{
    items: Array<{ loginKey: string }>;
    operationalLoginCandidates: Array<{ loginKey: string }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${rosterWorkspaceKey}/participant-roster`, {
    method: "POST",
    body: { rosterText: readFixture(current.roster).toString("utf8") }
  });
  assert.equal(rosterImport.status, 201, current.roster.sourcePath);
  assert.deepEqual(
    rosterImport.body.items.map(entry => entry.loginKey),
    [...current.roster.participantLoginKeys].sort()
  );
  assert.deepEqual(
    rosterImport.body.operationalLoginCandidates.map(entry => entry.loginKey),
    current.roster.operationalLoginKeys
  );

  for (const [invalidIndex, invalidFixture] of current.invalidXml.entries()) {
    const invalidDocument = readFixture(invalidFixture).toString("utf8");
    if (invalidFixture.kind === "participant-roster") {
      const invalidRoster = await requestJson<{
        error: string;
        details: { diagnostics: Array<{ code: string }> };
      }>(`/api/v1/tenants/${tenantKey}/workspaces/${rosterWorkspaceKey}/participant-roster`, {
        method: "POST",
        body: { rosterText: invalidDocument }
      });
      assert.equal(invalidRoster.status, 400, invalidFixture.sourcePath);
      assert.equal(invalidRoster.body.error, "participant_roster_xml_invalid");
      assert.ok(
        invalidRoster.body.details.diagnostics.some(
          diagnostic => diagnostic.code === invalidFixture.diagnosticCode
        ),
        invalidFixture.sourcePath
      );
      continue;
    }
    const workspaceKey = `integration-workspace-current-e2e-invalid-${invalidIndex + 1}`;
    await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
      method: "POST",
      body: { workspaceKey, displayName: workspaceKey }
    });
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: invalidFixture.sourcePath.split("/").at(-1),
        mediaType: "application/xml",
        sourceDocument: invalidDocument
      }
    });
    assert.equal(sourcePackage.status, 201, invalidFixture.sourcePath);
    const importResult = await requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
    });
    assert.equal(importResult.status, 201, invalidFixture.sourcePath);
    assert.equal(
      importResult.body.importJob.status,
      "failed",
      invalidFixture.sourcePath
    );
    assert.ok(
      importResult.body.importJob.diagnostics.some(
        diagnostic => diagnostic.code === invalidFixture.diagnosticCode
      ),
      invalidFixture.sourcePath
    );
    assert.equal(importResult.body.stagedContentRelease, null);
  }

  const collisionWorkspaceKey = "integration-workspace-current-e2e-collision";
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: {
      workspaceKey: collisionWorkspaceKey,
      displayName: collisionWorkspaceKey
    }
  });
  await uploadMinimalOriginalUnitDependencies(
    tenantKey,
    collisionWorkspaceKey,
    ["UNIT.SAMPLE", "UNIT.SAMPLE-2"]
  );
  const primaryCollisionFixture = current.validBooklets.find(
    fixture =>
      fixture.fixture === current.bookletIdentityCollision.collidesWithFixture
  );
  assert.ok(primaryCollisionFixture);
  const primaryUpload = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${collisionWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "Booklet.xml",
        mediaType: "application/xml",
        sourceDocument: readFixture(primaryCollisionFixture).toString("utf8")
      }
    }
  );
  assert.equal(primaryUpload.status, 201);
  const duplicateUpload = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${collisionWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "Booklet_sameBookletID.xml",
        mediaType: "application/xml",
        sourceDocument: readFixture(
          current.bookletIdentityCollision
        ).toString("utf8")
      }
    }
  );
  assert.equal(duplicateUpload.status, 409);
  assert.equal(
    duplicateUpload.body.error,
    current.bookletIdentityCollision.diagnosticCode
  );

  const resourceWorkspaceKey = "integration-workspace-current-e2e-resource";
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey: resourceWorkspaceKey, displayName: resourceWorkspaceKey }
  });
  const resourceBuffer = readFixture(current.resource);
  const resourceUpload = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${resourceWorkspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "AnyResource.txt",
      mediaType: "text/plain",
      sourceDocument: resourceBuffer.toString("utf8")
    }
  });
  assert.equal(resourceUpload.status, 201);
  const resourceDownload = await fetch(
    `${baseUrl}/api/v1/tenants/${tenantKey}/workspaces/${resourceWorkspaceKey}/source-packages/${resourceUpload.body.sourcePackage.sourcePackageId}/download`
  );
  assert.equal(resourceDownload.status, 200);
  assert.deepEqual(
    Buffer.from(await resourceDownload.arrayBuffer()),
    resourceBuffer
  );
}

export async function checkDuplicateFileIdentities(
  { requestJson, uploadMinimalOriginalUnitDependencies }: Pick<IntegrationHttp, "requestJson" | "uploadMinimalOriginalUnitDependencies">
): Promise<void> {
  type BookletIdentityCollision = {
    fixture: string;
    sourcePath: string;
    collidesWithSourcePath: string;
    bookletKey: string;
    sha256: string;
    diagnosticCode: string;
  };
  type CrossFileRosterCollisions = {
    sameWorkspaceLoginFixtures: Array<{
      fixture: string;
      sourcePath: string;
      sha256: string;
    }>;
    crossWorkspaceFixture: {
      fixture: string;
      sourcePath: string;
      sha256: string;
    };
    loginName: string;
    groupId: string;
    loginDiagnosticCode: string;
    groupDiagnosticCode: string;
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as {
    bookletIdentityCollisions: BookletIdentityCollision[];
    crossFileRosterCollisions: CrossFileRosterCollisions;
  };
  const expectation = corpus.bookletIdentityCollisions[0];
  assert.ok(expectation);
  const sourceDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, expectation.fixture),
    "utf8"
  );
  const originalPlayerHtml = readFileSync(
    resolve(
      originalTestcenterCorpusRoot,
      "players/verona-player-simple-6.0.html"
    ),
    "utf8"
  );
  assert.equal(
    createHash("sha256").update(sourceDocument).digest("hex"),
    expectation.sha256,
    expectation.sourcePath
  );
  assert.match(
    sourceDocument,
    new RegExp(`<Id>\\s*${expectation.bookletKey.replaceAll(".", "\\.")}\\s*</Id>`)
  );

  const tenantKey = "integration-tenant-original-booklet-identity";
  const workspaceKey = "integration-workspace-original-booklet-identity";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });
  await uploadMinimalOriginalUnitDependencies(tenantKey, workspaceKey, [
    "UNIT.SAMPLE",
    "UNIT.SAMPLE-2"
  ]);

  const originalUpload = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "Booklet.xml",
      mediaType: "application/xml",
      sourceDocument
    }
  });
  assert.equal(originalUpload.status, 201, expectation.collidesWithSourcePath);

  const duplicateFileName = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "booklet.XML",
        mediaType: "application/xml",
        sourceDocument: sourceDocument.replace(
          expectation.bookletKey,
          "BOOKLET.DIFFERENT-100"
        )
      }
    }
  );
  assert.equal(duplicateFileName.status, 409);
  assert.equal(
    duplicateFileName.body.error,
    "source_package_file_name_duplicate"
  );

  const duplicateBookletId = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "Booklet_sameBookletID.xml",
        mediaType: "application/xml",
        sourceDocument
      }
    }
  );
  assert.equal(duplicateBookletId.status, 409);
  assert.equal(
    duplicateBookletId.body.error,
    "source_package_booklet_id_duplicate"
  );
  const sourcePackagesAfterConflicts = await requestJson<{
    items: Array<{ sourcePackage: { sourcePackageId: string } }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`);
  assert.equal(sourcePackagesAfterConflicts.body.items.length, 3);
  assert.ok(
    sourcePackagesAfterConflicts.body.items.some(
      item =>
        item.sourcePackage.sourcePackageId ===
        originalUpload.body.sourcePackage.sourcePackageId
    )
  );

  for (const identityCase of [
    {
      fileName: "CY_Unit100.xml",
      duplicateFileName: "CY_Unit100-copy.xml",
      fixture: "units/CY_Unit100.xml",
      id: "CY-Unit.Sample-100",
      diagnosticCode: "source_package_unit_id_duplicate"
    },
    {
      fileName: "SysCheck.xml",
      duplicateFileName: "SysCheck-copy.xml",
      fixture: "system-checks/SysCheck.xml",
      id: "SYSCHECK.SAMPLE",
      diagnosticCode: "source_package_syscheck_id_duplicate"
    }
  ]) {
    const identityDocument = readFileSync(
      resolve(originalTestcenterCorpusRoot, identityCase.fixture),
      "utf8"
    );
    const identityUpload = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: identityCase.fileName,
        mediaType: "application/xml",
        sourceDocument: identityDocument
      }
    });
    assert.equal(identityUpload.status, 201, identityCase.fileName);
    const duplicateIdentity = await requestJson<{ error: string }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
      {
        method: "POST",
        body: {
          fileName: identityCase.duplicateFileName,
          mediaType: "application/xml",
          sourceDocument: identityDocument.replace(
            identityCase.id,
            identityCase.id.toLowerCase()
          )
        }
      }
    );
    assert.equal(duplicateIdentity.status, 409, identityCase.duplicateFileName);
    assert.equal(
      duplicateIdentity.body.error,
      identityCase.diagnosticCode,
      identityCase.duplicateFileName
    );
  }

  const rosterDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, "rosters/CY_Logins_SM.xml"),
    "utf8"
  );
  const rosterUpload = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "CY_Logins_SM.xml",
      mediaType: "application/xml",
      sourceDocument: rosterDocument
    }
  });
  assert.equal(rosterUpload.status, 201);
  const duplicateRosterIdentity = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "renamed-session-logins.xml",
        mediaType: "application/xml",
        sourceDocument: rosterDocument
          .replace('id="login-variants"', 'id="LOGIN-VARIANTS"')
          .replace('name="SM-1"', 'name="sm-1"')
      }
    }
  );
  assert.equal(duplicateRosterIdentity.status, 409);
  assert.equal(
    duplicateRosterIdentity.body.error,
    "source_package_testtakers_id_duplicate"
  );

  const playerUpload = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "verona-player-simple-6.0.html",
      mediaType: "text/html",
      sourceDocument: originalPlayerHtml
    }
  });
  assert.equal(playerUpload.status, 201);
  const duplicatePlayerIdentity = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "same-player-with-another-name.html",
        mediaType: "text/html",
        sourceDocument: originalPlayerHtml.replace(
          '"id": "verona-player-simple"',
          '"id": "VERONA-PLAYER-SIMPLE"'
        )
      }
    }
  );
  assert.equal(duplicatePlayerIdentity.status, 409);
  assert.equal(
    duplicatePlayerIdentity.body.error,
    "source_package_resource_id_duplicate"
  );
  const nextMinorPlayer = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "verona-player-simple-6.1.html",
      mediaType: "text/html",
      sourceDocument: originalPlayerHtml.replace(
        '"version": "6.0.4"',
        '"version": "6.1.0"'
      )
    }
  });
  assert.equal(nextMinorPlayer.status, 201);
  const metadataFreePlayer = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "legacy-player-6.0.html",
      mediaType: "text/html",
      sourceDocument: "<!doctype html><html><title>Legacy player</title></html>"
    }
  });
  assert.equal(metadataFreePlayer.status, 201);
  const duplicateMetadataFreePlayer = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "legacy-player@6.0.html",
        mediaType: "text/html",
        sourceDocument: "<!doctype html><html><title>Legacy player copy</title></html>"
      }
    }
  );
  assert.equal(duplicateMetadataFreePlayer.status, 409);
  assert.equal(
    duplicateMetadataFreePlayer.body.error,
    "source_package_resource_id_duplicate"
  );

  const replacement = await requestJson<{
    replacementSourcePackage: { sourcePackageId: string; status: string };
    importJob: { status: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${originalUpload.body.sourcePackage.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: "Booklet.xml",
        mediaType: "application/xml",
        sourceDocument
      }
    }
  );
  assert.equal(replacement.status, 201);
  assert.equal(replacement.body.replacementSourcePackage.status, "uploaded");
  assert.equal(replacement.body.importJob.status, "completed");

  const packageRosterDocument = rosterDocument
    .replace(
      /(<Group\b[^>]*\bid=")([^"]+)/g,
      (_match, prefix: string, groupId: string) => `${prefix}package-${groupId}`
    )
    .replace(
      /(<Login\b[^>]*\bname=")([^"]+)/g,
      (_match, prefix: string, loginName: string) =>
        `${prefix}package-${loginName}`
    );
  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <resources>
            <resource identifier="BOOKLET-ONE" href="Booklet.xml" />
            <resource identifier="BOOKLET-TWO" href="Booklet_sameBookletID.xml" />
            <resource identifier="PLAYER-ONE" href="players/verona-player-simple-6.0.html" />
            <resource identifier="PLAYER-TWO" href="players/same-player-with-another-name.html" />
          </resources>
        </manifest>
      `
    },
    { fileName: "export/Booklet.xml", content: sourceDocument },
    {
      fileName: "export/Booklet_sameBookletID.xml",
      content: sourceDocument
    },
    {
      fileName: "export/Unit.xml",
      content: "<Unit><Metadata><Id>UNIT.CASE</Id></Metadata></Unit>"
    },
    {
      fileName: "export/Unit-copy.xml",
      content: "<Unit><Metadata><Id>unit.case</Id></Metadata></Unit>"
    },
    {
      fileName: "export/SysCheck.xml",
      content: "<SysCheck><Metadata><Id>SYSCHECK.CASE</Id></Metadata></SysCheck>"
    },
    {
      fileName: "export/SysCheck-copy.xml",
      content: "<SysCheck><Metadata><Id>syscheck.case</Id></Metadata></SysCheck>"
    },
    {
      fileName: "export/CY_Logins_SM.xml",
      content: packageRosterDocument
    },
    {
      fileName: "export/renamed-session-logins.xml",
      content: packageRosterDocument
        .replace(
          'id="package-login-variants"',
          'id="PACKAGE-LOGIN-VARIANTS"'
        )
        .replace('name="package-SM-1"', 'name="PACKAGE-sm-1"')
    },
    {
      fileName: "export/players/verona-player-simple-6.0.html",
      content: originalPlayerHtml
    },
    {
      fileName: "export/players/same-player-with-another-name.html",
      content: originalPlayerHtml.replace(
        '"id": "verona-player-simple"',
        '"id": "VERONA-PLAYER-SIMPLE"'
      )
    }
  ]);
  const packageUpload = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "duplicate-booklet-identities.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });
  assert.equal(packageUpload.status, 201);

  const packageImport = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ code: string; message: string }>;
    };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: packageUpload.body.sourcePackage.sourcePackageId }
  });
  assert.equal(packageImport.status, 201);
  assert.equal(packageImport.body.importJob.status, "failed");
  assert.deepEqual(
    packageImport.body.importJob.diagnostics.map(diagnostic => diagnostic.code),
    [
      "source_document_testtakers_booklet_missing",
      "source_document_testtakers_booklet_missing",
      "source_document_booklet_unit_missing",
      "source_document_booklet_unit_missing",
      "source_document_booklet_unit_missing",
      "source_document_booklet_unit_missing",
      expectation.diagnosticCode,
      "testcenter_xml_unit_id_duplicate",
      "testcenter_xml_syscheck_id_duplicate",
      "testcenter_xml_testtakers_id_duplicate",
      "testcenter_resource_id_duplicate"
    ]
  );
  assert.match(
    packageImport.body.importJob.diagnostics.find(
      diagnostic => diagnostic.code === expectation.diagnosticCode
    )?.message ?? "",
    /Booklet\.xml.*Booklet_sameBookletID\.xml.*BOOKLET\.SAMPLE-100/
  );
  assert.match(
    packageImport.body.importJob.diagnostics.find(
      diagnostic =>
        diagnostic.code === "testcenter_xml_testtakers_id_duplicate"
    )?.message ?? "",
    /CY_Logins_SM\.xml.*renamed-session-logins\.xml.*group and login assignments/
  );
  assert.equal(packageImport.body.stagedContentRelease, null);

  const crossFileRoster = corpus.crossFileRosterCollisions;
  const sameWorkspaceRosterDocuments =
    crossFileRoster.sameWorkspaceLoginFixtures.map(fixture => {
      const content = readFileSync(
        resolve(originalTestcenterCorpusRoot, fixture.fixture),
        "utf8"
      );
      assert.equal(
        createHash("sha256").update(content).digest("hex"),
        fixture.sha256,
        fixture.sourcePath
      );
      return { ...fixture, content };
    });
  const crossWorkspaceRosterDocument = readFileSync(
    resolve(
      originalTestcenterCorpusRoot,
      crossFileRoster.crossWorkspaceFixture.fixture
    ),
    "utf8"
  );
  assert.equal(
    createHash("sha256").update(crossWorkspaceRosterDocument).digest("hex"),
    crossFileRoster.crossWorkspaceFixture.sha256,
    crossFileRoster.crossWorkspaceFixture.sourcePath
  );
  const crossFileRosterZip = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <resources>
            <resource identifier="ROSTER-LOGIN-ONE" href="rosters/login-one.xml" />
            <resource identifier="ROSTER-LOGIN-TWO" href="rosters/login-two.xml" />
            <resource identifier="ROSTER-GROUP-ONE" href="rosters/group-one.xml" />
            <resource identifier="ROSTER-GROUP-TWO" href="rosters/group-two.xml" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/rosters/login-one.xml",
      content: sameWorkspaceRosterDocuments[0]!.content
    },
    {
      fileName: "export/rosters/login-two.xml",
      content: sameWorkspaceRosterDocuments[1]!.content.replace(
        'name="double_login"',
        'name="DOUBLE_LOGIN"'
      )
    },
    {
      fileName: "export/rosters/group-one.xml",
      content: crossWorkspaceRosterDocument
    },
    {
      fileName: "export/rosters/group-two.xml",
      content: crossWorkspaceRosterDocument
        .replace('id="another_group"', 'id="ANOTHER_GROUP"')
        .replace('name="another_login"', 'name="another_login_variant"')
    }
  ]);
  const crossFileRosterPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "cross-file-roster-identities.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${crossFileRosterZip}`
    }
  });
  assert.equal(crossFileRosterPackage.status, 201);
  const crossFileRosterImport = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ code: string; message: string }>;
    };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId:
        crossFileRosterPackage.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(crossFileRosterImport.status, 201);
  assert.equal(crossFileRosterImport.body.importJob.status, "failed");
  const crossFileDiagnostics =
    crossFileRosterImport.body.importJob.diagnostics.filter(diagnostic =>
      [
        crossFileRoster.loginDiagnosticCode,
        crossFileRoster.groupDiagnosticCode
      ].includes(diagnostic.code)
    );
  assert.deepEqual(
    crossFileDiagnostics.map(diagnostic => diagnostic.code),
    [
      crossFileRoster.loginDiagnosticCode,
      crossFileRoster.groupDiagnosticCode
    ]
  );
  assert.match(
    crossFileDiagnostics[0]?.message ?? "",
    new RegExp(
      `login-one\\.xml.*login-two\\.xml.*${crossFileRoster.loginName}`,
      "i"
    )
  );
  assert.match(
    crossFileDiagnostics[1]?.message ?? "",
    new RegExp(
      `group-one\\.xml.*group-two\\.xml.*${crossFileRoster.groupId}`,
      "i"
    )
  );
  assert.equal(crossFileRosterImport.body.stagedContentRelease, null);

  const duplicatePathZip = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <resources>
            <resource identifier="ASSET-ONE" href="resources/Asset.bin" />
            <resource identifier="ASSET-TWO" href="resources/asset.BIN" />
          </resources>
        </manifest>
      `
    },
    { fileName: "export/resources/Asset.bin", content: "asset one" },
    { fileName: "export/resources/asset.BIN", content: "asset two" }
  ]);
  const duplicatePathPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "duplicate-case-insensitive-paths.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${duplicatePathZip}`
    }
  });
  assert.equal(duplicatePathPackage.status, 201);
  const duplicatePathImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: duplicatePathPackage.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(duplicatePathImport.status, 201);
  assert.equal(duplicatePathImport.body.importJob.status, "failed");
  assert.deepEqual(
    duplicatePathImport.body.importJob.diagnostics.map(
      diagnostic => diagnostic.code
    ),
    ["source_document_zip_entry_name_duplicate"]
  );
  assert.equal(duplicatePathImport.body.stagedContentRelease, null);

  const duplicateManifestIdentifierZip = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <resources>
            <resource identifier="ASSET.CASE" href="resources/one.bin" />
            <resource identifier="asset.case" href="resources/two.bin" />
          </resources>
        </manifest>
      `
    },
    { fileName: "export/resources/one.bin", content: "asset one" },
    { fileName: "export/resources/two.bin", content: "asset two" }
  ]);
  const duplicateManifestIdentifierPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "duplicate-manifest-resource-identifiers.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${duplicateManifestIdentifierZip}`
    }
  });
  assert.equal(duplicateManifestIdentifierPackage.status, 201);
  const duplicateManifestIdentifierImport = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ code: string; message: string }>;
    };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId:
        duplicateManifestIdentifierPackage.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(duplicateManifestIdentifierImport.status, 201);
  assert.equal(duplicateManifestIdentifierImport.body.importJob.status, "failed");
  assert.deepEqual(
    duplicateManifestIdentifierImport.body.importJob.diagnostics.map(
      diagnostic => diagnostic.code
    ),
    ["source_document_manifest_resource_id_duplicate"]
  );
  assert.match(
    duplicateManifestIdentifierImport.body.importJob.diagnostics[0]?.message ??
      "",
    /imsmanifest\.xml.*ASSET\.CASE.*asset\.case/
  );
  assert.equal(
    duplicateManifestIdentifierImport.body.stagedContentRelease,
    null
  );

  const unsafePathZip = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <resources>
            <resource identifier="SAFE" href="resources/safe.bin" />
          </resources>
        </manifest>
      `
    },
    { fileName: "export/resources/safe.bin", content: "safe" },
    { fileName: "../escape.bin", content: "escape" },
    { fileName: "/absolute.bin", content: "absolute" },
    { fileName: "C:/drive.bin", content: "drive" },
    { fileName: "export\\backslash.bin", content: "backslash" }
  ]);
  const unsafePathPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "unsafe-entry-paths.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${unsafePathZip}`
    }
  });
  assert.equal(unsafePathPackage.status, 201);
  const unsafePathImport = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ code: string; message: string }>;
    };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: unsafePathPackage.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(unsafePathImport.status, 201);
  assert.equal(unsafePathImport.body.importJob.status, "failed");
  assert.deepEqual(
    unsafePathImport.body.importJob.diagnostics.map(
      diagnostic => diagnostic.code
    ),
    [
      "source_document_zip_entry_path_invalid",
      "source_document_zip_entry_path_invalid",
      "source_document_zip_entry_path_invalid",
      "source_document_zip_entry_path_invalid"
    ]
  );
  assert.deepEqual(
    unsafePathImport.body.importJob.diagnostics.map(
      diagnostic => diagnostic.message.match(/'([^']+)'/)?.[1]
    ),
    ["../escape.bin", "/absolute.bin", "C:/drive.bin", "export\\backslash.bin"]
  );
  assert.equal(unsafePathImport.body.stagedContentRelease, null);
}

export async function checkDuplicateRosterIdentities(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-global-testtakers-identities";
  const firstWorkspaceKey = "integration-workspace-testtakers-identities-a";
  const secondWorkspaceKey = "integration-workspace-testtakers-identities-b";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  for (const workspaceKey of [firstWorkspaceKey, secondWorkspaceKey]) {
    const workspace = await requestJson(
      `/api/v1/tenants/${tenantKey}/workspaces`,
      {
        method: "POST",
        body: { workspaceKey, displayName: workspaceKey }
      }
    );
    assert.equal(workspace.status, 201);
  }

  const originalRoster = [
    "<Testtakers>",
    '  <Group id="shared-original-group">',
    '    <Login mode="monitor-study" name="shared-original-login" />',
    "  </Group>",
    "</Testtakers>"
  ].join("\n");
  const originalUpload = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${firstWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "original-testtakers.xml",
        mediaType: "application/xml",
        sourceDocument: originalRoster
      }
    }
  );
  assert.equal(originalUpload.status, 201);

  const duplicateLoginZip = createZipBase64([
    {
      fileName: "rosters/duplicate-login.xml",
      content: originalRoster
        .replace("shared-original-group", "different-group")
        .replace("shared-original-login", "SHARED-ORIGINAL-LOGIN")
    }
  ]);
  const duplicateLogin = await requestJson<{
    error: string;
    details: {
      loginName: string;
      conflictingWorkspaceKey: string;
      sameWorkspace: boolean;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${secondWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "duplicate-login.zip",
        mediaType: "application/zip",
        sourceDocument: `data:application/zip;base64,${duplicateLoginZip}`
      }
    }
  );
  assert.equal(duplicateLogin.status, 409);
  assert.equal(
    duplicateLogin.body.error,
    "source_package_testtakers_login_duplicate"
  );
  assert.equal(duplicateLogin.body.details.loginName, "SHARED-ORIGINAL-LOGIN");
  assert.equal(
    duplicateLogin.body.details.conflictingWorkspaceKey,
    firstWorkspaceKey
  );
  assert.equal(duplicateLogin.body.details.sameWorkspace, false);

  const duplicateGroup = await requestJson<{
    error: string;
    details: {
      groupId: string;
      conflictingWorkspaceKey: string;
      sameWorkspace: boolean;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${secondWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "duplicate-group.json",
        mediaType: "application/json",
        sourceDocument: {
          metadata: { description: "Duplicate group boundary" },
          groups: [
            {
              id: "SHARED-ORIGINAL-GROUP",
              label: "Duplicate group boundary",
              logins: [
                {
                  name: "different-login",
                  mode: "monitor-study"
                }
              ]
            }
          ]
        }
      }
    }
  );
  assert.equal(duplicateGroup.status, 409);
  assert.equal(
    duplicateGroup.body.error,
    "source_package_testtakers_group_duplicate"
  );
  assert.equal(duplicateGroup.body.details.groupId, "SHARED-ORIGINAL-GROUP");
  assert.equal(
    duplicateGroup.body.details.conflictingWorkspaceKey,
    firstWorkspaceKey
  );
  assert.equal(duplicateGroup.body.details.sameWorkspace, false);

  const replacementZip = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: [
        "<manifest><resources>",
        '  <resource identifier="BOOKLET.IDENTITY-REPLACEMENT" href="Booklet.xml" />',
        '  <resource identifier="UNIT.IDENTITY-REPLACEMENT" href="Unit.xml" />',
        '  <resource identifier="ROSTER.IDENTITY-REPLACEMENT" href="Testtakers.xml" />',
        "</resources></manifest>"
      ].join("\n")
    },
    {
      fileName: "export/Booklet.xml",
      content: [
        "<Booklet>",
        "  <Metadata><Id>BOOKLET.IDENTITY-REPLACEMENT</Id><Label>Identity replacement</Label></Metadata>",
        '  <Units><Unit id="UNIT.IDENTITY-REPLACEMENT" label="Identity replacement" /></Units>',
        "</Booklet>"
      ].join("\n")
    },
    {
      fileName: "export/Unit.xml",
      content: [
        "<Unit>",
        "  <Metadata><Id>UNIT.IDENTITY-REPLACEMENT</Id><Label>Identity replacement</Label></Metadata>",
        "</Unit>"
      ].join("\n")
    },
    {
      fileName: "export/Testtakers.xml",
      content: originalRoster.replace(
        "</Testtakers>",
        "  <!-- replacement roster -->\n</Testtakers>"
      )
    }
  ]);
  const failedReplacement = await requestJson<{
    replacementSourcePackage: { sourcePackageId: string; status: string };
    importJob: { status: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${firstWorkspaceKey}/source-packages/${originalUpload.body.sourcePackage.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: "replacement-testtakers.xml",
        mediaType: "application/xml",
        sourceDocument: originalRoster
      }
    }
  );
  assert.equal(failedReplacement.status, 201);
  assert.equal(failedReplacement.body.importJob.status, "failed");
  assert.equal(
    failedReplacement.body.replacementSourcePackage.status,
    "rejected"
  );

  const replacement = await requestJson<{
    sourcePackage: { sourcePackageId: string; status: string };
    importJob: { status: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${firstWorkspaceKey}/source-packages/${failedReplacement.body.replacementSourcePackage.sourcePackageId}/retry-import`,
    {
      method: "POST",
      body: {
        fileName: "replacement-testtakers.zip",
        mediaType: "application/zip",
        sourceDocument: `data:application/zip;base64,${replacementZip}`
      }
    }
  );
  assert.equal(replacement.status, 200);
  assert.equal(
    replacement.body.importJob.status,
    "completed",
    JSON.stringify(replacement.body)
  );
  assert.equal(replacement.body.sourcePackage.status, "accepted");

  const duplicateAfterReplacement = await requestJson<{
    error: string;
    details: { conflictingSourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${secondWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "duplicate-after-replacement.xml",
        mediaType: "application/xml",
        sourceDocument: originalRoster
      }
    }
  );
  assert.equal(duplicateAfterReplacement.status, 409);
  assert.equal(
    duplicateAfterReplacement.body.error,
    "source_package_testtakers_login_duplicate"
  );
  assert.equal(
    duplicateAfterReplacement.body.details.conflictingSourcePackageId,
    replacement.body.sourcePackage.sourcePackageId
  );

  const distinctRoster = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${secondWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "distinct-testtakers.xml",
        mediaType: "application/xml",
        sourceDocument: originalRoster
          .replace("shared-original-group", "distinct-group")
          .replace("shared-original-login", "distinct-login")
      }
    }
  );
  assert.equal(distinctRoster.status, 201);

  const deletedRoster = await requestJson<{
    report: { deleted: Array<{ sourcePackageId: string }> };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${secondWorkspaceKey}/source-package-deletions`,
    {
      method: "POST",
      body: {
        items: [
          {
            sourcePackageId: distinctRoster.body.sourcePackage.sourcePackageId,
            confirmation: "distinct-testtakers.xml"
          }
        ]
      }
    }
  );
  assert.equal(deletedRoster.status, 200);
  assert.deepEqual(
    deletedRoster.body.report.deleted.map(item => item.sourcePackageId),
    [distinctRoster.body.sourcePackage.sourcePackageId]
  );
  const reuploadedRoster = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${secondWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "distinct-testtakers.xml",
        mediaType: "application/xml",
        sourceDocument: originalRoster
          .replace("shared-original-group", "distinct-group")
          .replace("shared-original-login", "distinct-login")
      }
    }
  );
  assert.equal(reuploadedRoster.status, 201);

  const isolatedTenantKey = `${tenantKey}-isolated`;
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey: isolatedTenantKey, displayName: isolatedTenantKey }
  });
  await requestJson(`/api/v1/tenants/${isolatedTenantKey}/workspaces`, {
    method: "POST",
    body: {
      workspaceKey: firstWorkspaceKey,
      displayName: firstWorkspaceKey
    }
  });
  const isolatedTenantRoster = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${isolatedTenantKey}/workspaces/${firstWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "isolated-tenant-testtakers.xml",
        mediaType: "application/xml",
        sourceDocument: originalRoster
      }
    }
  );
  assert.equal(isolatedTenantRoster.status, 201);
}
