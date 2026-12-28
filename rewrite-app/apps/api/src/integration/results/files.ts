import assert from "node:assert/strict";
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName } from "pdf-lib";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";
import { createVeronaPlayerMetadataV2 } from "../fixtures/verona.js";

export async function checkAttachmentRequests(
  { baseUrl, requestJson }: Pick<IntegrationHttp, "baseUrl" | "requestJson">
): Promise<void> {
  const tenantKey = "attachment-tenant";
  const workspaceKey = "attachment-workspace";
  let platformSignIn = await requestJson<{ sessionToken: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "integration.admin",
        password: "integration-secret"
      }
    }
  );
  if (platformSignIn.status === 401) {
    const bootstrap = await requestJson("/api/v1/admin/auth/bootstrap", {
      method: "POST",
      body: {
        username: "integration.admin",
        displayName: "Integration Admin",
        password: "integration-secret"
      }
    });
    assert.equal(bootstrap.status, 201);
    platformSignIn = await requestJson<{ sessionToken: string }>(
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "integration.admin",
          password: "integration-secret"
        }
      }
    );
  }
  assert.equal(platformSignIn.status, 200);
  const authorization = `Bearer ${platformSignIn.body.sessionToken}`;

  const tenant = await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    headers: { authorization },
    body: { tenantKey, displayName: "Attachment Tenant" }
  });
  assert.equal(tenant.status, 201);
  const workspace = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces`,
    {
      method: "POST",
      headers: { authorization },
      body: { workspaceKey, displayName: "Attachment Workspace" }
    }
  );
  assert.equal(workspace.status, 201);

  const bookletKey = "BOOKLET.ATTACHMENT";
  const unitKey = "UNIT.ATTACHMENT";
  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest>
          <resources>
            <resource identifier="${bookletKey}" href="booklets/Booklet.xml" />
            <resource identifier="${unitKey}" href="units/Unit.xml" />
            <resource identifier="attachment-player" href="players/Player.html" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/Booklet.xml",
      content: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Attachment Booklet</Label></Metadata>
          <Units><Unit id="${unitKey}" alias="attachment-unit" label="Photo Unit" /></Units>
        </Booklet>
      `
    },
    {
      fileName: "export/units/Unit.xml",
      content: `
        <Unit xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
          xsi:noNamespaceSchemaLocation="https://www.iqb.hu-berlin.de/testcenter/17.6/definitions/vo_Unit.xsd">
          <Metadata><Id>${unitKey}</Id><Label>Photo Unit</Label></Metadata>
          <Definition player="attachment-player"><![CDATA[<p>Photo Unit</p>]]></Definition>
          <BaseVariables>
            <Variable id="participant-photo" type="attachment" format="capture-image" />
            <Variable id="reference-image" type="attachment" format="image" />
            <Variable id="spoken-answer" type="attachment" format="audio" />
            <Variable id="geogebra-file" type="attachment" format="ggb-file" />
            <Variable id="custom-file" type="attachment" format="scanner-pdf" />
            <Variable id="untyped-file" type="attachment" />
          </BaseVariables>
          <DerivedVariables>
            <Variable id="derived-photo" type="attachment" format="capture-image" />
          </DerivedVariables>
        </Unit>
      `
    },
    {
      fileName: "export/players/Player.html",
      content: `<!doctype html><script type="application/ld+json">${createVeronaPlayerMetadataV2(
        { id: "attachment-player" }
      )}</script><main>Attachment Player</main>`
    }
  ]);
  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    headers: { authorization },
    body: {
      fileName: "attachment-export.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });
  assert.equal(sourcePackage.status, 201);
  const importResult = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ code: string; message: string }>;
    };
    stagedContentRelease: {
      contentReleaseId: string;
      runtimeSnapshot: {
        bookletEntries: Array<{
          unitEntries: Array<{
            requestedAttachments?: Array<{
              variableId: string;
              attachmentType: string;
            }>;
          }>;
        }>;
      };
    } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    headers: { authorization },
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  assert.equal(importResult.status, 201);
  assert.equal(
    importResult.body.importJob.status,
    "completed",
    JSON.stringify(importResult.body.importJob.diagnostics)
  );
  const stagedContentRelease = importResult.body.stagedContentRelease;
  assert.ok(stagedContentRelease);
  assert.deepEqual(
    stagedContentRelease.runtimeSnapshot.bookletEntries[0]
      ?.unitEntries[0]?.requestedAttachments,
    [
      {
        variableId: "participant-photo",
        attachmentType: "capture-image"
      },
      {
        variableId: "reference-image",
        attachmentType: "image"
      },
      {
        variableId: "spoken-answer",
        attachmentType: "audio"
      },
      {
        variableId: "geogebra-file",
        attachmentType: "ggb-file"
      },
      {
        variableId: "custom-file",
        attachmentType: "scanner-pdf"
      },
      {
        variableId: "untyped-file",
        attachmentType: ""
      }
    ]
  );
  const activation = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${stagedContentRelease.contentReleaseId}/activate`,
    {
      method: "POST",
      headers: { authorization },
      body: { activatedByActorId: "attachment-integration" }
    }
  );
  assert.equal(activation.status, 200);

  const roster = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      headers: { authorization },
      body: {
        rosterText: [
          {
            loginKey: "attachment-a",
            groupKey: "group-a",
            groupLabel: "Attachment Group A",
            bookletKey,
            booklets: [{ id: bookletKey, codes: "suffix-a" }],
            displayName: "Attachment Alpha"
          },
          {
            loginKey: "attachment-b",
            groupKey: "group-b",
            bookletKey,
            displayName: "Attachment Beta"
          }
        ]
      }
    }
  );
  assert.equal(roster.status, 201);

  for (const [loginKey, groupKey] of [
    ["attachment-a", "group-a"],
    ["attachment-b", "group-b"]
  ]) {
    const launch = await requestJson<{ testRun: { testRunId: string } }>(
      "/api/v1/participant/starter:launch",
      {
        method: "POST",
        body: { tenantKey, workspaceKey, loginKey, groupKey, bookletKey,
          ...(loginKey === "attachment-a" ? { participantCode: "suffix-a" } : {}) }
      }
    );
    assert.equal(launch.status, 200);
    assert.ok(launch.body.testRun.testRunId);
  }

  const missingSession = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/attachments`
  );
  assert.equal(missingSession.status, 401);
  assert.equal(missingSession.body.error, "admin_session_missing");

  const inventory = await requestJson<{
    items: Array<{
      attachmentId: string;
      groupKey: string;
      loginKey: string;
      participantCode: string | null;
      groupLabel: string;
      variableId: string;
      attachmentType: string;
      dataType: string;
      attachmentFileIds: string[];
    }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/attachments`, {
    headers: { authorization }
  });
  assert.equal(inventory.status, 200);
  assert.equal(inventory.body.items.length, 12);
  assert.ok(inventory.body.items.filter(item => item.groupKey === "group-a")
    .every(item => item.participantCode === "suffix-a" && item.groupLabel === "Attachment Group A"));
  assert.ok(inventory.body.items.filter(item => item.groupKey === "group-b")
    .every(item => item.participantCode === null && item.groupLabel === "group-b"));
  assert.deepEqual(
    inventory.body.items
      .filter(item => item.groupKey === "group-a")
      .map(item => [item.variableId, item.attachmentType]),
    [
      ["custom-file", "scanner-pdf"],
      ["geogebra-file", "ggb-file"],
      ["participant-photo", "capture-image"],
      ["reference-image", "image"],
      ["spoken-answer", "audio"],
      ["untyped-file", ""]
    ]
  );
  assert.ok(
    inventory.body.items.every(item => item.dataType === "missing")
  );

  const groupMonitor = await requestJson<{
    adminUser: { adminUserId: string };
  }>("/api/v1/admin/users", {
    method: "POST",
    headers: { authorization },
    body: {
      username: "attachment.group.monitor",
      password: "attachment-group-monitor-secret",
      roleAssignments: [
        {
          role: "group_monitor",
          accessMode: "read_write",
          tenantKey,
          workspaceKey,
          groupKey: "group-a"
        }
      ]
    }
  });
  assert.equal(groupMonitor.status, 201);
  const groupMonitorSignIn = await requestJson<{ sessionToken: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "attachment.group.monitor",
        password: "attachment-group-monitor-secret"
      }
    }
  );
  assert.equal(groupMonitorSignIn.status, 200);
  const groupAuthorization = `Bearer ${groupMonitorSignIn.body.sessionToken}`;
  const scopedInventory = await requestJson<typeof inventory.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/attachments`,
    { headers: { authorization: groupAuthorization } }
  );
  assert.equal(scopedInventory.status, 200);
  assert.equal(scopedInventory.body.items.length, 6);
  assert.ok(
    scopedInventory.body.items.every(item => item.groupKey === "group-a")
  );
  const attachmentPagesPath =
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
    "/attachments/pages.pdf";
  const allPagesResponse = await fetch(`${baseUrl}${attachmentPagesPath}`, {
    headers: { authorization }
  });
  assert.equal(allPagesResponse.status, 200);
  assert.equal(allPagesResponse.headers.get("content-type"), "application/pdf");
  assert.match(
    allPagesResponse.headers.get("content-disposition") ?? "",
    /attachment-pages\.pdf/
  );
  assert.equal(allPagesResponse.headers.get("cache-control"), "private, no-store");
  const allPagesPdf = await PDFDocument.load(
    await allPagesResponse.arrayBuffer()
  );
  assert.equal(allPagesPdf.getPageCount(), 2);
  assert.equal(allPagesPdf.catalog.get(PDFName.of("Outlines")), undefined);

  const scopedPagesResponse = await fetch(
    `${baseUrl}${attachmentPagesPath}?labelTemplate=${encodeURIComponent("%GROUP% | %LOGIN% | %VAR%")}`,
    { headers: { authorization: groupAuthorization } }
  );
  assert.equal(scopedPagesResponse.status, 200);
  const scopedPagesPdf = await PDFDocument.load(
    await scopedPagesResponse.arrayBuffer()
  );
  assert.equal(scopedPagesPdf.getPageCount(), 1);
  assert.equal(scopedPagesPdf.getTitle(), "group-a | attachment-a | participant-photo");

  const forbiddenPages = await requestJson<{ error: string }>(
    `${attachmentPagesPath}?groupKey=group-b`,
    { headers: { authorization: groupAuthorization } }
  );
  assert.equal(forbiddenPages.status, 403);
  assert.equal(forbiddenPages.body.error, "attachment_group_scope_forbidden");
  const groupBAttachment = inventory.body.items.find(
    item =>
      item.groupKey === "group-b" && item.variableId === "participant-photo"
  );
  assert.ok(groupBAttachment);
  const forbiddenAttachment = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/attachments/${encodeURIComponent(groupBAttachment.attachmentId)}`,
    { headers: { authorization: groupAuthorization } }
  );
  assert.equal(forbiddenAttachment.status, 403);
  assert.equal(
    forbiddenAttachment.body.error,
    "attachment_group_scope_forbidden"
  );

  const groupAAttachment = inventory.body.items.find(
    item =>
      item.groupKey === "group-a" && item.variableId === "participant-photo"
  );
  assert.ok(groupAAttachment);
  const attachmentPath =
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/attachments/` +
    encodeURIComponent(groupAAttachment.attachmentId);
  const unsupportedAttachment = inventory.body.items.find(
    item => item.groupKey === "group-a" && item.variableId === "reference-image"
  );
  assert.ok(unsupportedAttachment);
  const unsupportedAttachmentPath =
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/attachments/` +
    encodeURIComponent(unsupportedAttachment.attachmentId);
  const unsupportedPage = await requestJson<{ error: string }>(
    `${unsupportedAttachmentPath}/page.pdf`,
    { headers: { authorization: groupAuthorization } }
  );
  assert.equal(unsupportedPage.status, 409);
  assert.equal(
    unsupportedPage.body.error,
    "attachment_capture_type_unsupported"
  );
  const unsupportedUpload = await requestJson<{ error: string }>(
    `${unsupportedAttachmentPath}/files`,
    {
      method: "POST",
      headers: { authorization: groupAuthorization },
      body: {
        fileName: "unsupported.png",
        mediaType: "image/png",
        dataBase64: ""
      }
    }
  );
  assert.equal(unsupportedUpload.status, 409);
  assert.equal(
    unsupportedUpload.body.error,
    "attachment_capture_type_unsupported"
  );
  const singlePageResponse = await fetch(
    `${baseUrl}${attachmentPath}/page.pdf?labelTemplate=${encodeURIComponent("%TESTTAKER% | %CODE%")}`,
    { headers: { authorization: groupAuthorization } }
  );
  assert.equal(singlePageResponse.status, 200);
  const singlePagePdf = await PDFDocument.load(
    await singlePageResponse.arrayBuffer()
  );
  assert.equal(singlePagePdf.getPageCount(), 1);
  assert.match(singlePagePdf.getTitle() ?? "", /^Attachment Alpha \| att-/);
  const originalCodeResponse = await fetch(
    `${baseUrl}${attachmentPath}/page.pdf?layout=original&labelTemplate=${encodeURIComponent("%GROUP%|%LOGIN%|%CODE%|%CODE%")}`,
    { headers: { authorization: groupAuthorization } }
  );
  assert.equal(originalCodeResponse.status, 200);
  assert.equal((await PDFDocument.load(await originalCodeResponse.arrayBuffer())).getTitle(),
    "group-a|attachment-a|suffix-a|suffix-a");
  for (const path of [attachmentPagesPath, `${attachmentPath}/page.pdf`]) {
    const originalResponse = await fetch(`${baseUrl}${path}?layout=original`, {
      headers: { authorization: groupAuthorization }
    });
    assert.equal(originalResponse.status, 200);
    assert.equal(originalResponse.headers.get("cache-control"), "private, no-store");
    const originalPdf = await PDFDocument.load(await originalResponse.arrayBuffer());
    assert.equal(originalPdf.getPageCount(), 1);
    assert.equal(originalPdf.catalog.get(PDFName.of("PageMode"))?.toString(), "/UseOutlines");
    const outlines = originalPdf.catalog.lookup(PDFName.of("Outlines"), PDFDict);
    const firstBookmark = originalPdf.context.lookup(outlines.get(PDFName.of("First")), PDFDict);
    assert.equal(firstBookmark.lookup(PDFName.of("Dest"), PDFArray).get(0)?.toString(), originalPdf.getPages()[0]!.ref.toString());
    assert.equal(firstBookmark.get(PDFName.of("A")), undefined);
    const multilineLabel = Array.from({ length: 55 }, (_, index) =>
      `R${String(index + 1).padStart(2, "0")}`).join("\n");
    const overflowResponse = await fetch(
      `${baseUrl}${path}?layout=original&labelTemplate=${encodeURIComponent(multilineLabel)}`,
      { headers: { authorization: groupAuthorization } }
    );
    assert.equal(overflowResponse.status, 200);
    assert.equal(overflowResponse.headers.get("cache-control"), "private, no-store");
    const overflowPdf = await PDFDocument.load(await overflowResponse.arrayBuffer());
    assert.equal(overflowPdf.getPageCount(), 2);
    assert.equal(overflowPdf.getTitle(), multilineLabel);
    const overflowOutlines = overflowPdf.catalog.lookup(PDFName.of("Outlines"), PDFDict);
    const overflowBookmark = overflowPdf.context.lookup(overflowOutlines.get(PDFName.of("First")), PDFDict);
    assert.equal(overflowBookmark.lookup(PDFName.of("Dest"), PDFArray).get(0)?.toString(), overflowPdf.getPages()[0]!.ref.toString());
    const emptyLabelResponse = await fetch(`${baseUrl}${path}?layout=original&labelTemplate=`, {
      headers: { authorization: groupAuthorization }
    });
    assert.equal(emptyLabelResponse.status, 200);
    const emptyLabelPdf = await PDFDocument.load(await emptyLabelResponse.arrayBuffer());
    assert.equal(emptyLabelPdf.getTitle(), "");
    assert.equal(emptyLabelPdf.getPageCount(), 1);
    const emptyOutlines = emptyLabelPdf.catalog.lookup(PDFName.of("Outlines"), PDFDict);
    const emptyBookmark = emptyLabelPdf.context.lookup(emptyOutlines.get(PDFName.of("First")), PDFDict);
    assert.equal(emptyBookmark.lookup(PDFName.of("Title"), PDFHexString).decodeText(), "");
    const denied = await requestJson<{ error: string }>(`${path}?layout=original`);
    assert.equal(denied.status, 401);
  }
  const forbiddenOriginalPages = await requestJson<{ error: string }>(
    `${attachmentPagesPath}?layout=original&groupKey=group-b`,
    { headers: { authorization: groupAuthorization } }
  );
  assert.equal(forbiddenOriginalPages.status, 403);
  assert.equal(forbiddenOriginalPages.body.error, "attachment_group_scope_forbidden");
  const invalidImage = await requestJson<{ error: string }>(
    `${attachmentPath}/files`,
    {
      method: "POST",
      headers: { authorization: groupAuthorization },
      body: {
        fileName: "not-a-photo.png",
        mediaType: "image/png",
        dataBase64: Buffer.from("not a png", "utf8").toString("base64")
      }
    }
  );
  assert.equal(invalidImage.status, 400);
  assert.equal(invalidImage.body.error, "attachment_image_signature_invalid");

  const onePixelPng =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const uploaded = await requestJson<{
    attachment: {
      dataType: string;
      attachmentFileIds: string[];
      lastModified: number;
    };
  }>(`${attachmentPath}/files`, {
    method: "POST",
    headers: { authorization: groupAuthorization },
    body: {
      fileName: "participant photo.png",
      mediaType: "image/png",
      dataBase64: onePixelPng
    }
  });
  assert.equal(uploaded.status, 201);
  assert.equal(uploaded.body.attachment.dataType, "image");
  assert.equal(uploaded.body.attachment.attachmentFileIds.length, 1);
  assert.equal(typeof uploaded.body.attachment.lastModified, "number");
  const attachmentFileId = uploaded.body.attachment.attachmentFileIds[0];
  assert.ok(attachmentFileId);

  const download = await fetch(
    `${baseUrl}${attachmentPath}/files/${encodeURIComponent(attachmentFileId)}`,
    { headers: { authorization: groupAuthorization } }
  );
  assert.equal(download.status, 200);
  assert.equal(download.headers.get("content-type"), "image/png");
  assert.equal(download.headers.get("cache-control"), "private, no-store");
  assert.match(download.headers.get("content-disposition") ?? "", /^inline;/);
  assert.deepEqual(
    Buffer.from(await download.arrayBuffer()),
    Buffer.from(onePixelPng, "base64")
  );

  const deleted = await requestJson<{
    attachment: { dataType: string; attachmentFileIds: string[] };
  }>(`${attachmentPath}/files/${encodeURIComponent(attachmentFileId)}`, {
    method: "DELETE",
    headers: { authorization: groupAuthorization }
  });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.attachment.dataType, "missing");
  assert.deepEqual(deleted.body.attachment.attachmentFileIds, []);

  const missingMultipartFile = new FormData();
  missingMultipartFile.set("type", "image");
  const missingMultipartResponse = await fetch(
    `${baseUrl}${attachmentPath}/files?type=image`,
    {
      method: "POST",
      headers: { authorization: groupAuthorization },
      body: missingMultipartFile
    }
  );
  assert.equal(missingMultipartResponse.status, 400);
  assert.equal(
    (await missingMultipartResponse.json()).error,
    "invalid_multipart_attachment"
  );

  const originalCaptureName = "Originalaufnahme; Prüfung 100%.png";
  const originalCaptureForm = new FormData();
  originalCaptureForm.set("type", "image");
  originalCaptureForm.set(
    "attachment",
    new Blob([Buffer.from(onePixelPng, "base64")], { type: "image/png" }),
    originalCaptureName
  );
  const multipartUploadResponse = await fetch(
    `${baseUrl}${attachmentPath}/files?type=image`,
    {
      method: "POST",
      headers: { authorization: groupAuthorization },
      body: originalCaptureForm
    }
  );
  assert.equal(multipartUploadResponse.status, 201);
  const multipartUpload = (await multipartUploadResponse.json()) as {
    attachment: { dataType: string; attachmentFileIds: string[] };
  };
  assert.equal(multipartUpload.attachment.dataType, "image");
  assert.equal(multipartUpload.attachment.attachmentFileIds.length, 1);
  const multipartAttachmentFileId =
    multipartUpload.attachment.attachmentFileIds[0];
  assert.ok(multipartAttachmentFileId);
  const multipartDownload = await fetch(
    `${baseUrl}${attachmentPath}/files/${encodeURIComponent(multipartAttachmentFileId)}`,
    { headers: { authorization: groupAuthorization } }
  );
  assert.equal(multipartDownload.status, 200);
  const downloadName = multipartDownload.headers
    .get("content-disposition")?.split("filename*=UTF-8''")[1];
  assert.ok(downloadName);
  assert.equal(decodeURIComponent(downloadName), originalCaptureName);
  assert.deepEqual(
    Buffer.from(await multipartDownload.arrayBuffer()),
    Buffer.from(onePixelPng, "base64")
  );
  const multipartDeleted = await requestJson<{
    attachment: { dataType: string; attachmentFileIds: string[] };
  }>(
    `${attachmentPath}/files/${encodeURIComponent(multipartAttachmentFileId)}`,
    {
      method: "DELETE",
      headers: { authorization: groupAuthorization }
    }
  );
  assert.equal(multipartDeleted.status, 200);
  assert.equal(multipartDeleted.body.attachment.dataType, "missing");

  const allActivity = await requestJson<{
    items: Array<{
      activityEvent: {
        eventType: string;
        details: Record<string, unknown>;
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?limit=100`,
    { headers: { authorization } }
  );
  assert.deepEqual(
    allActivity.body.items
      .filter(
        item =>
          item.activityEvent.details["attachmentId"] ===
          groupAAttachment.attachmentId
      )
      .map(item => item.activityEvent.eventType)
      .sort(),
    [
      "attachment_file_deleted",
      "attachment_file_deleted",
      "attachment_file_uploaded",
      "attachment_file_uploaded"
    ]
  );
}
