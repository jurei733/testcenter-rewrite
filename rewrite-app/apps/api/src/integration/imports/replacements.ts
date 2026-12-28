import assert from "node:assert/strict";
import type {
  CreateImportJobResponse,
  CreateSourcePackageResponse,
  ListSourcePackagesResponse,
  ListImportJobsResponse,
  ListContentReleasesResponse,
  ListWorkspaceActivityEventsResponse,
  GetContentReleaseResponse,
  GetImportJobResponse,
  GetSourcePackageResponse,
  RetrySourcePackageImportResponse
} from "@testcenter-rewrite-app/contracts";
import type { IntegrationHttp } from "../http.js";
import type { TestContext } from "node:test";
import { createIsolatedServer, closeServer } from "../servers.js";

export async function checkWorkspaceFiles(
  { requestJson, requestText }: Pick<IntegrationHttp, "requestJson" | "requestText">
): Promise<void> {
  const tenantKey = "integration-tenant-file-types";
  const workspaceKey = "integration-workspace-file-types";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const fixtures = [
    ["participants.xml", "application/xml", "<?xml version=\"1.0\"?><Testtakers/>", "Testtakers"],
    ["booklet.xml", "application/xml", "<tc:Booklet xmlns:tc=\"urn:testcenter\"/>", "Booklet"],
    ["system-check.xml", "application/xml", "<SysCheck/>", "SysCheck"],
    ["unit.xml", "application/xml", "<Unit/>", "Unit"],
    ["player.html", "text/html", "<!doctype html><html></html>", "Resource"],
    ["delivery.zip", "application/zip", "data:application/zip;base64,UEs=", "Package"]
  ] as const;

  const sourcePackageIds = new Map<string, string>();
  for (const [fileName, mediaType, sourceDocument] of fixtures) {
    const upload = await requestJson<{ sourcePackage: { sourcePackageId: string } }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
      {
        method: "POST",
        body: { fileName, mediaType, sourceDocument }
      }
    );
    assert.equal(upload.status, 201);
    sourcePackageIds.set(fileName, upload.body.sourcePackage.sourcePackageId);
  }

  const failedImport = await requestJson<{
    importJob: { status: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackageIds.get("booklet.xml") }
  });
  assert.equal(failedImport.status, 201);
  assert.equal(failedImport.body.importJob.status, "failed");

  const files = await requestJson<ListSourcePackagesResponse>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`
  );
  assert.equal(files.status, 200);
  assert.deepEqual(
    Object.fromEntries(
      files.body.items.map(item => [item.sourcePackage.fileName, item.fileType])
    ),
    Object.fromEntries(fixtures.map(([fileName, , , fileType]) => [fileName, fileType]))
  );
  assert.equal(files.body.filteredCount, fixtures.length);
  assert.deepEqual(
    {
      totalCount: files.body.workspaceSummary.totalCount,
      validCount: files.body.workspaceSummary.validCount,
      pendingCount: files.body.workspaceSummary.pendingCount,
      invalidCount: files.body.workspaceSummary.invalidCount,
      warningFileCount: files.body.workspaceSummary.warningFileCount
    },
    {
      totalCount: fixtures.length,
      validCount: 0,
      pendingCount: fixtures.length - 1,
      invalidCount: 1,
      warningFileCount: 0
    }
  );
  assert.deepEqual(
    files.body.workspaceSummary.fileTypes.map(summary => ({
      fileType: summary.fileType,
      totalCount: summary.totalCount,
      pendingCount: summary.pendingCount,
      invalidCount: summary.invalidCount
    })),
    [
      { fileType: "Testtakers", totalCount: 1, pendingCount: 1, invalidCount: 0 },
      { fileType: "Booklet", totalCount: 1, pendingCount: 0, invalidCount: 1 },
      { fileType: "SysCheck", totalCount: 1, pendingCount: 1, invalidCount: 0 },
      { fileType: "Unit", totalCount: 1, pendingCount: 1, invalidCount: 0 },
      { fileType: "Resource", totalCount: 1, pendingCount: 1, invalidCount: 0 },
      { fileType: "Package", totalCount: 1, pendingCount: 1, invalidCount: 0 }
    ]
  );

  const booklets = await requestJson<ListSourcePackagesResponse>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages?fileType=Booklet`
  );
  assert.equal(booklets.status, 200);
  assert.equal(booklets.body.filteredCount, 1);
  assert.equal(booklets.body.workspaceSummary.totalCount, fixtures.length);
  assert.deepEqual(
    booklets.body.items.map(item => [item.sourcePackage.fileName, item.fileType]),
    [["booklet.xml", "Booklet"]]
  );

  const filesByName = await requestJson<ListSourcePackagesResponse>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages?sortBy=fileName&sortDirection=asc&limit=3`
  );
  assert.equal(filesByName.status, 200);
  assert.equal(filesByName.body.filteredCount, fixtures.length);
  assert.deepEqual(
    filesByName.body.items.map(item => item.sourcePackage.fileName),
    ["booklet.xml", "delivery.zip", "participants.xml"]
  );

  const filesBySize = await requestJson<ListSourcePackagesResponse>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages?sortBy=fileSize&sortDirection=desc&limit=2`
  );
  assert.equal(filesBySize.status, 200);
  const expectedLargestFiles = [...files.body.items]
    .sort((left, right) =>
      (right.fileSizeBytes ?? -1) - (left.fileSizeBytes ?? -1) ||
      left.sourcePackage.sourcePackageId.localeCompare(
        right.sourcePackage.sourcePackageId
      )
    )
    .slice(0, 2)
    .map(item => item.sourcePackage.fileName);
  assert.deepEqual(
    filesBySize.body.items.map(item => item.sourcePackage.fileName),
    expectedLargestFiles
  );

  const sortedCsv = await requestText(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/source-packages.csv?sortBy=fileName&sortDirection=desc&limit=2`
  );
  assert.equal(sortedCsv.status, 200);
  assert.ok(
    sortedCsv.body.indexOf('"unit.xml"') <
      sortedCsv.body.indexOf('"system-check.xml"')
  );

  const invalidSortField = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages?sortBy=unknown`
  );
  assert.equal(invalidSortField.status, 400);
  assert.equal(
    invalidSortField.body.error,
    "source_package_sort_field_invalid"
  );

  const invalidSortDirection = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages?sortDirection=sideways`
  );
  assert.equal(invalidSortDirection.status, 400);
  assert.equal(
    invalidSortDirection.body.error,
    "source_package_sort_direction_invalid"
  );
}

export async function checkCompetingCorrections(
  { requestJson }: Pick<IntegrationHttp, "requestJson">,
  t: TestContext
): Promise<void> {
  const tenantKey = "f29-corrections";
  const workspacesUrl = `/api/v1/tenants/${tenantKey}/workspaces`;
  const post = <T>(path: string, body: unknown) =>
    requestJson<T>(path, { method: "POST", body });
  assert.equal((await post("/api/v1/platform/tenants", { tenantKey, displayName: tenantKey })).status, 201);

  const invalidDocument = '{"booklets":[]}';
  const correction = (key: string) => ({
    fileName: `${key}.json`,
    mediaType: "application/json",
    sourceDocument: {
      booklets: [{
        bookletKey: key,
        title: `Booklet ${key}`,
        units: [{ unitKey: `unit-${key}`, title: `Unit ${key}` }]
      }]
    }
  });
  const invalidCorrection = { ...correction("invalid"), sourceDocument: invalidDocument };

  for (const scenario of ["valid-valid", "valid-invalid", "still-rejected"] as const) {
    await t.test(scenario, async () => {
      const workspaceUrl = `${workspacesUrl}/${scenario}`;
      assert.equal((await post(workspacesUrl, { workspaceKey: scenario, displayName: scenario })).status, 201);
      const upload = await post<CreateSourcePackageResponse>(`${workspaceUrl}/source-packages`,
        { ...invalidCorrection, fileName: "original.json" });
      assert.equal(upload.status, 201);
      const sourceId = upload.body.sourcePackage.sourcePackageId;
      const sourceUrl = `${workspaceUrl}/source-packages/${sourceId}`;
      const importUrl = `${workspaceUrl}/import-jobs`;
      const original = await post<CreateImportJobResponse>(importUrl, { sourcePackageId: sourceId });
      assert.equal(original.status, 201);
      assert.equal(original.body.importJob.status, "failed");
      assert.equal(original.body.importJob.diagnostics[0]?.code, "source_document_runtime_structure_invalid");
      const originalJobUrl = `${importUrl}/${original.body.importJob.importJobId}`;
      const previous = (await requestJson<GetImportJobResponse>(originalJobUrl)).body.importJobDetail;
      assert.equal(previous.sourcePackage?.status, "rejected");

      const retry = (payload: unknown) =>
        post<RetrySourcePackageImportResponse & { error?: string }>(`${sourceUrl}/retry-import`, payload);
      const sameInvalidCorrection = { ...invalidCorrection, fileName: "original.json" };
      const candidates = [correction("first"), scenario === "valid-valid" ? correction("second") : sameInvalidCorrection];
      if (scenario === "valid-valid") {
        const otherWorkspace = "other-owner";
        assert.equal((await post(workspacesUrl, {
          workspaceKey: otherWorkspace, displayName: otherWorkspace
        })).status, 201);
        const wrongWorkspace = await post<{ error: string }>(
          `${workspacesUrl}/${otherWorkspace}/source-packages/${sourceId}/retry-import`, candidates[0]);
        assert.equal(wrongWorkspace.status, 409);
        assert.equal(wrongWorkspace.body.error, "source_package_workspace_mismatch");
      }
      const successfulRetries: RetrySourcePackageImportResponse[] = [];
      let winner: RetrySourcePackageImportResponse;
      let winnerPayload: (typeof candidates)[number];
      if (scenario === "still-rejected") {
        // Identical invalid input is still an independent sequential attempt.
        for (let i = 0; i < 2; i++) {
          const failed = await retry(sameInvalidCorrection);
          assert.equal(failed.status, 200);
          assert.deepEqual(failed.body.sourcePackage, previous.sourcePackage);
          assert.equal(failed.body.importJob.status, "failed");
          assert.deepEqual(failed.body.importJob.diagnostics, previous.importJob.diagnostics);
          assert.equal(failed.body.stagedContentRelease, null);
          successfulRetries.push(failed.body);
        }
        winnerPayload = candidates[0]!;
        const result = await retry(winnerPayload);
        assert.equal(result.status, 200);
        winner = result.body;
        successfulRetries.push(winner);
      } else {
        const pair = await Promise.all(candidates.map(retry));
        assert.deepEqual(pair.map(result => result.status).sort(), [200, 409]);
        assert.equal(pair.find(result => result.status === 409)?.body.error, "source_package_retry_not_allowed");
        const committedIndex = pair.findIndex(result => result.status === 200);
        const committed = pair[committedIndex]!.body;
        successfulRetries.push(committed);
        if (committed.importJob.status === "failed") {
          assert.equal(scenario, "valid-invalid");
          assert.equal(committedIndex, 1);
          assert.equal(committed.sourcePackage.status, "rejected");
          assert.equal(committed.stagedContentRelease, null);
          const releases = await requestJson<ListContentReleasesResponse>(`${workspaceUrl}/content-releases`);
          assert.deepEqual(releases.body.items, []);
          // A new correction of the now-rejected version may proceed.
          winnerPayload = candidates[0]!;
          const result = await retry(winnerPayload);
          assert.equal(result.status, 200);
          winner = result.body;
          successfulRetries.push(winner);
        } else {
          winner = committed;
          winnerPayload = candidates[committedIndex]!;
        }
      }

      assert.equal(winner.importJob.status, "completed");
      assert.equal(winner.sourcePackage.status, "accepted");
      assert.equal(winner.sourcePackage.sourcePackageId, sourceId);
      assert.equal(winner.sourcePackage.fileName, winnerPayload.fileName);
      assert.deepEqual(JSON.parse(winner.sourcePackage.sourceDocument!), winnerPayload.sourceDocument);
      const release = winner.stagedContentRelease;
      assert.ok(release);
      assert.equal(release.status, "staged");
      assert.equal(release.importJobId, winner.importJob.importJobId);
      assert.deepEqual(release.runtimeSnapshot.bookletEntries.map(entry => entry.bookletKey),
        [winnerPayload.fileName.replace(".json", "")]);

      const [source, jobs, releases, earlier, releaseDetail, activity] = await Promise.all([
        requestJson<GetSourcePackageResponse>(sourceUrl),
        requestJson<ListImportJobsResponse>(importUrl),
        requestJson<ListContentReleasesResponse>(`${workspaceUrl}/content-releases`),
        requestJson<GetImportJobResponse>(originalJobUrl),
        requestJson<GetContentReleaseResponse>(`${workspaceUrl}/content-releases/${release.contentReleaseId}`),
        requestJson<ListWorkspaceActivityEventsResponse>(`${workspaceUrl}/activity-events`)
      ]);
      assert.deepEqual(source.body.sourcePackageDetail.sourcePackage, winner.sourcePackage);
      assert.deepEqual(jobs.body.items.map(item => item.importJob.importJobId).sort(),
        [previous.importJob, ...successfulRetries.map(result => result.importJob)]
          .map(job => job.importJobId).sort());
      assert.deepEqual(earlier.body.importJobDetail.importJob, previous.importJob);
      assert.equal(earlier.body.importJobDetail.contentRelease, null);
      assert.deepEqual(releases.body.items.map(item => item.contentRelease.contentReleaseId), [release.contentReleaseId]);
      assert.deepEqual(releaseDetail.body.contentReleaseDetail.importJob, winner.importJob);
      assert.equal(releaseDetail.body.contentReleaseDetail.sourcePackage?.sourcePackageId, sourceId);
      assert.deepEqual(releaseDetail.body.contentReleaseDetail.contentRelease, release);

      const events = activity.body.items.map(item => item.activityEvent);
      const retryEvents = events.filter(event => event.eventType === "source_package_import_retried");
      assert.equal(retryEvents.length, successfulRetries.length);
      for (const result of successfulRetries) {
        const event = retryEvents.find(event => event.details.importJobId === result.importJob.importJobId);
        assert.equal(event?.subjectId, sourceId);
        assert.equal(event.details.stagedContentReleaseId, result.stagedContentRelease?.contentReleaseId ?? null);
        assert.equal(events.filter(event => event.subjectId === result.importJob.importJobId &&
          event.eventType === (result.importJob.status === "completed" ? "import_job_completed" : "import_job_failed")).length, 1);
      }
    });
  }
}

export async function checkConcurrentCorrectionAndImport(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">,
  t: TestContext
): Promise<void> {
  let pauseSourceRead: ((id: string) => Promise<void>) | undefined;
  const { server, baseUrl } = await createIsolatedServer({}, {
    decorateRepository: repository => ({
      ...repository,
      async getSourcePackageById(id) {
        const source = await repository.getSourcePackageById(id);
        await pauseSourceRead?.(id);
        return source;
      }
    })
  });
  t.after(() => closeServer(server));
  const post = <T>(url: string, body: unknown) => requestJsonAt<T>(baseUrl, url, { method: "POST", body });
  const get = async <T>(url: string) => {
    const response = await requestJsonAt<T>(baseUrl, url);
    assert.equal(response.status, 200);
    return response.body;
  };
  const tenantKey = "f29-mixed-imports";
  const workspacesUrl = `/api/v1/tenants/${tenantKey}/workspaces`;
  assert.equal((await post("/api/v1/platform/tenants", { tenantKey, displayName: tenantKey })).status, 201);
  const invalidDocument = '{"booklets":[]}';
  const correctedDocument = { booklets: [{
    bookletKey: "fixed-booklet", title: "Corrected booklet",
    units: [{ unitKey: "fixed-unit", title: "Corrected unit" }]
  }] };
  const signal = () => {
    let resolve!: () => void;
    const promise = new Promise<void>(done => { resolve = done; });
    return { promise, resolve };
  };
  const race = async <A, B>(sourcePackageId: string, first: () => Promise<A>, second: () => Promise<B>) => {
    const gate = () => ({ read: signal(), resume: signal() });
    const firstRead = gate();
    const secondRead = gate();
    const reads = [firstRead, secondRead];
    pauseSourceRead = async id => {
      const current = id === sourcePackageId ? reads.shift() : undefined;
      if (current) {
        current.read.resolve();
        await current.resume.promise;
      }
    };
    const firstRequest = first();
    let secondRequest: Promise<B> | undefined;
    try {
      assert.equal(await Promise.race([firstRead.read.promise, firstRequest]), undefined);
      secondRequest = second();
      assert.equal(await Promise.race([secondRead.read.promise, secondRequest]), undefined);
      firstRead.resume.resolve();
      const winner = await firstRequest;
      secondRead.resume.resolve();
      return [winner, await secondRequest] as const;
    } finally {
      pauseSourceRead = undefined;
      firstRead.resume.resolve();
      secondRead.resume.resolve();
      await Promise.allSettled([firstRequest, secondRequest]);
    }
  };

  for (const first of ["correction", "ordinary"] as const) {
    await t.test(`${first} writes first`, async () => {
      const workspaceUrl = `${workspacesUrl}/${first}`;
      assert.equal((await post(workspacesUrl, { workspaceKey: first, displayName: first })).status, 201);
      const importUrl = `${workspaceUrl}/import-jobs`;
      const releasesUrl = `${workspaceUrl}/content-releases`;
      const upload = await post<CreateSourcePackageResponse>(`${workspaceUrl}/source-packages`, {
        fileName: "original.json", mediaType: "application/json", sourceDocument: invalidDocument
      });
      assert.equal(upload.status, 201);
      const sourcePackageId = upload.body.sourcePackage.sourcePackageId;
      const sourceUrl = `${workspaceUrl}/source-packages/${sourcePackageId}`;
      const ordinary = () => post<CreateImportJobResponse & { error?: string }>(importUrl, { sourcePackageId });
      const correction = () => post<RetrySourcePackageImportResponse & { error?: string }>(`${sourceUrl}/retry-import`, {
        fileName: "corrected.json", sourceDocument: correctedDocument
      });
      const original = await ordinary();
      assert.equal(original.status, 201);
      assert.equal(original.body.importJob.status, "failed");
      assert.equal(original.body.importJob.diagnostics[0]?.code, "source_document_runtime_structure_invalid");
      const originalJobUrl = `${importUrl}/${original.body.importJob.importJobId}`;

      let corrected: RetrySourcePackageImportResponse;
      const failedJobs = [original.body.importJob];
      if (first === "correction") {
        const [winner, stale] = await race(sourcePackageId, correction, ordinary);
        assert.equal(stale.status, 409);
        assert.equal(stale.body.error, "source_package_import_conflict");
        assert.equal(winner.status, 200);
        corrected = winner.body;
      } else {
        const [winner, stale] = await race(sourcePackageId, ordinary, correction);
        assert.equal(stale.status, 409);
        assert.equal(stale.body.error, "source_package_retry_not_allowed");
        assert.equal(winner.status, 201);
        assert.equal(winner.body.importJob.status, "failed");
        assert.deepEqual(winner.body.importJob.diagnostics, original.body.importJob.diagnostics);
        assert.equal(winner.body.stagedContentRelease, null);
        failedJobs.push(winner.body.importJob);
        assert.deepEqual((await get<ListContentReleasesResponse>(releasesUrl)).items, []);
        const fresh = await correction();
        assert.equal(fresh.status, 200);
        corrected = fresh.body;
      }

      assert.equal(corrected.importJob.status, "completed");
      const release = corrected.stagedContentRelease;
      assert.ok(release);
      assert.equal(release.status, "staged");
      assert.equal(release.activatedAt, null);
      const [source, jobs, releases, earlier, detail, activity] = await Promise.all([
        get<GetSourcePackageResponse>(sourceUrl), get<ListImportJobsResponse>(importUrl),
        get<ListContentReleasesResponse>(releasesUrl), get<GetImportJobResponse>(originalJobUrl),
        get<GetContentReleaseResponse>(`${releasesUrl}/${release.contentReleaseId}`),
        get<ListWorkspaceActivityEventsResponse>(`${workspaceUrl}/activity-events`)
      ]);
      const storedSource = source.sourcePackageDetail.sourcePackage;
      assert.deepEqual(storedSource, corrected.sourcePackage);
      assert.equal(storedSource.status, "accepted");
      assert.equal(storedSource.fileName, "corrected.json");
      assert.deepEqual(JSON.parse(storedSource.sourceDocument!), correctedDocument);
      assert.deepEqual(jobs.items.map(item => item.importJob.importJobId).sort(),
        [...failedJobs, corrected.importJob].map(job => job.importJobId).sort());
      assert.deepEqual(earlier.importJobDetail.importJob, original.body.importJob);
      assert.equal(earlier.importJobDetail.contentRelease, null);
      assert.deepEqual(releases.items.map(item => item.contentRelease.contentReleaseId), [release.contentReleaseId]);
      assert.deepEqual(detail.contentReleaseDetail.importJob, corrected.importJob);
      assert.deepEqual(detail.contentReleaseDetail.sourcePackage, storedSource);
      assert.deepEqual(detail.contentReleaseDetail.contentRelease, release);
      const booklet = detail.contentReleaseDetail.contentRelease.runtimeSnapshot.bookletEntries[0];
      assert.equal(booklet?.bookletKey, "fixed-booklet");
      assert.equal(booklet?.displayLabel, "Corrected booklet");
      assert.deepEqual(booklet?.unitEntries.map(unit => unit.unitKey), ["fixed-unit"]);
      const events = activity.items.map(item => item.activityEvent);
      assert.equal(events.filter(event => event.eventType === "source_package_import_retried").length, 1);
      assert.equal(events.filter(event => event.eventType === "import_job_failed").length, failedJobs.length);
      assert.equal(events.filter(event => event.eventType === "import_job_completed").length, 1);

      const reimport = await ordinary();
      assert.equal(reimport.status, 201);
      assert.equal(reimport.body.importJob.status, "completed");
      assert.notEqual(reimport.body.stagedContentRelease?.contentReleaseId, release.contentReleaseId);
      assert.deepEqual(reimport.body.stagedContentRelease?.runtimeSnapshot, release.runtimeSnapshot);
      assert.equal((await correction()).status, 409);
    });
  }

  await t.test("ordinary dependency and roster import writes first", async () => {
    const workspaceKey = "dependencies";
    const workspaceUrl = `${workspacesUrl}/${workspaceKey}`;
    assert.equal((await post(workspacesUrl, { workspaceKey, displayName: workspaceKey })).status, 201);
    const upload = async (fileName: string, mediaType: string, sourceDocument: unknown) => {
      const result = await post<CreateSourcePackageResponse>(`${workspaceUrl}/source-packages`, {
        fileName, mediaType, sourceDocument
      });
      assert.equal(result.status, 201);
      return result.body.sourcePackage;
    };
    const unit = await upload("MixedUnit.xml", "application/xml",
      "<Unit><Metadata><Id>MIXED.UNIT</Id><Label>Mixed unit</Label></Metadata>" +
      "<Definition>Synthetic definition</Definition></Unit>");
    const booklet = await upload("MixedBooklet.xml", "application/xml",
      "<Booklet><Metadata><Id>MIXED.BOOKLET</Id><Label>Mixed booklet</Label></Metadata>" +
      '<Units><Unit id="MIXED.UNIT" label="Mixed unit" /></Units></Booklet>');
    const roster = (name: string) => ({
      metadata: { description: "Mixed import roster" },
      groups: [{
        id: "mixed-group", label: "Mixed group",
        logins: [{ name, mode: "run-hot-return", booklets: [{ id: "MIXED.BOOKLET", codes: "mixed-code" }] }]
      }]
    });
    const root = await upload("Testtakers-mixed.json", "application/json", roster("ordinary-login"));
    const sourceUrl = `${workspaceUrl}/source-packages/${root.sourcePackageId}`;
    const importUrl = `${workspaceUrl}/import-jobs`;
    const [ordinary, staleCorrection] = await race(root.sourcePackageId,
      () => post<CreateImportJobResponse>(importUrl, { sourcePackageId: root.sourcePackageId }),
      () => post<{ error: string }>(`${sourceUrl}/retry-import`, { sourceDocument: roster("correction-login") }));
    assert.equal(ordinary.status, 201);
    assert.equal(ordinary.body.importJob.status, "completed", JSON.stringify(ordinary.body.importJob.diagnostics));
    assert.equal(staleCorrection.status, 409);
    assert.equal(staleCorrection.body.error, "source_package_retry_not_allowed");
    assert.equal(ordinary.body.participantRosterImport?.importedCount, 1);
    const snapshotId = ordinary.body.importJob.sourcePackageId;
    assert.notEqual(snapshotId, root.sourcePackageId);
    const [storedRoot, jobs, releases, entries, activity] = await Promise.all([
      get<GetSourcePackageResponse>(sourceUrl), get<ListImportJobsResponse>(importUrl),
      get<ListContentReleasesResponse>(`${workspaceUrl}/content-releases`),
      get<{ items: Array<{ loginKey: string }> }>(`${workspaceUrl}/participant-roster`),
      get<ListWorkspaceActivityEventsResponse>(`${workspaceUrl}/activity-events`)
    ]);
    assert.deepEqual(storedRoot.sourcePackageDetail.sourcePackage, root);
    assert.deepEqual(entries.items.map(entry => entry.loginKey), ["ordinary-login"]);
    assert.deepEqual(jobs.items.map(item => item.importJob), [ordinary.body.importJob]);
    assert.deepEqual(releases.items.map(item => [item.contentRelease.status, item.sourcePackage?.sourcePackageId]),
      [["staged", snapshotId]]);
    assert.deepEqual(ordinary.body.stagedContentRelease?.runtimeSnapshot.bookletEntries.map(entry => entry.bookletKey),
      ["MIXED.BOOKLET"]);
    const events = activity.items.map(item => item.activityEvent);
    const assemblies = events.filter(event => event.eventType === "source_package_assembled");
    assert.deepEqual(assemblies.map(event => event.subjectId), [snapshotId]);
    const members = assemblies[0]?.details.sourcePackages as Array<{ sourcePackageId: string }>;
    assert.deepEqual(members.map(member => member.sourcePackageId).sort(),
      [root.sourcePackageId, booklet.sourcePackageId, unit.sourcePackageId].sort());
    const rosterEvents = events.filter(event => event.eventType === "participant_roster_imported");
    assert.deepEqual(rosterEvents.map(event => event.details.importJobId), [ordinary.body.importJob.importJobId]);
  });
}

export async function checkConcurrentReplacementOutcomes(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "f29-roster";
  const workspacesUrl = `/api/v1/tenants/${tenantKey}/workspaces`;
  const workspaceUrl = `${workspacesUrl}/owned`;
  const post = <T>(path: string, body: unknown) =>
    requestJson<T>(path, { method: "POST", body });
  assert.equal((await post("/api/v1/platform/tenants", { tenantKey, displayName: tenantKey })).status, 201);
  assert.equal((await post(workspacesUrl, { workspaceKey: "owned", displayName: "Owned" })).status, 201);

  const upload = async (fileName: string, sourceDocument: string, mediaType = "application/xml") => {
    const response = await post<CreateSourcePackageResponse>(`${workspaceUrl}/source-packages`,
      { fileName, mediaType, sourceDocument });
    assert.equal(response.status, 201);
    return response.body.sourcePackage.sourcePackageId;
  };
  const unitId = await upload("OwnedUnit.xml",
    "<Unit><Metadata><Id>OWNED.UNIT</Id><Label>Owned unit</Label></Metadata>" +
    "<Definition>Synthetic definition</Definition></Unit>");
  const bookletId = await upload("OwnedBooklet.xml",
    "<Booklet><Metadata><Id>OWNED.BOOKLET</Id><Label>Owned booklet</Label></Metadata>" +
    '<Units><Unit id="OWNED.UNIT" label="Owned unit" /></Units></Booklet>');
  const fileName = "Testtakers-f29.json";
  const sourceId = await upload(fileName, '{"booklets":[]}', "application/json");
  const jobListUrl = `${workspaceUrl}/import-jobs`;
  const original = await post<CreateImportJobResponse>(jobListUrl, { sourcePackageId: sourceId });
  assert.equal(original.status, 201);
  assert.equal(original.body.importJob.status, "failed");

  const candidate = (name: string) => ({
    sourceDocument: {
      metadata: { description: "Synthetic roster correction" },
      groups: [{
        id: "owned-group", label: "Owned group",
        logins: [{ name, mode: "run-hot-return", booklets: [{ id: "OWNED.BOOKLET", codes: "owned-code" }] }]
      }]
    }
  });
  const candidates = [candidate("f29-first"), candidate("f29-second")];
  const retryUrl = `${workspaceUrl}/source-packages/${sourceId}/retry-import`;
  const results = await Promise.all(candidates.map(value => post<RetrySourcePackageImportResponse>(retryUrl, value)));
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
  const winnerIndex = results.findIndex(result => result.status === 200);
  const winner = results[winnerIndex]!.body;
  assert.equal(winner.importJob.status, "completed", JSON.stringify(winner.importJob.diagnostics));
  assert.equal(winner.sourcePackage.status, "accepted");
  assert.equal(winner.sourcePackage.sourcePackageId, sourceId);
  assert.deepEqual(JSON.parse(winner.sourcePackage.sourceDocument!), candidates[winnerIndex]!.sourceDocument);
  const snapshotId = winner.importJob.sourcePackageId;
  assert.notEqual(snapshotId, sourceId);
  assert.deepEqual(winner.participantRosterImport, {
    sourceFileNames: [fileName], importedCount: 1, updatedCount: 0, operationalLoginCandidateCount: 0
  });
  assert.ok(winner.stagedContentRelease);
  assert.equal(winner.stagedContentRelease.status, "staged");
  assert.equal(winner.stagedContentRelease.importJobId, winner.importJob.importJobId);

  const [snapshot, roster, jobs, releases, activity] = await Promise.all([
    requestJson<GetSourcePackageResponse>(`${workspaceUrl}/source-packages/${snapshotId}`),
    requestJson<{ items: Array<{ loginKey: string }> }>(`${workspaceUrl}/participant-roster`),
    requestJson<ListImportJobsResponse>(jobListUrl),
    requestJson<ListContentReleasesResponse>(`${workspaceUrl}/content-releases`),
    requestJson<ListWorkspaceActivityEventsResponse>(`${workspaceUrl}/activity-events`)
  ]);
  assert.equal(snapshot.body.sourcePackageDetail.sourcePackage.fileName, "Testtakers-f29.workspace-dependencies.zip");
  assert.deepEqual(roster.body.items.map(item => item.loginKey),
    [candidates[winnerIndex]!.sourceDocument.groups[0]!.logins[0]!.name]);
  assert.deepEqual(jobs.body.items.map(item => item.importJob.importJobId).sort(),
    [original.body.importJob.importJobId, winner.importJob.importJobId].sort());
  assert.equal(releases.body.items.length, 1);
  assert.equal(releases.body.items[0]?.sourcePackage?.sourcePackageId, snapshotId);
  const events = activity.body.items.map(item => item.activityEvent);
  const assemblies = events.filter(event => event.eventType === "source_package_assembled");
  assert.equal(assemblies.length, 1);
  assert.equal(assemblies[0]?.details.rootSourcePackageId, sourceId);
  assert.equal(assemblies[0]?.subjectId, snapshotId);
  const members = assemblies[0]?.details.sourcePackages as Array<{ sourcePackageId: string }>;
  assert.deepEqual(members.map(member => member.sourcePackageId).sort(), [sourceId, bookletId, unitId].sort());
  const rosterEvents = events.filter(event => event.eventType === "participant_roster_imported");
  assert.equal(rosterEvents.length, 1);
  assert.equal(rosterEvents[0]?.details.importJobId, winner.importJob.importJobId);
  assert.equal(rosterEvents[0]?.details.sourcePackageId, snapshotId);
}

export async function checkRetryImport(
  { baseUrl, requestJson, requestText }: Pick<IntegrationHttp, "baseUrl" | "requestJson" | "requestText">
): Promise<void> {
  const tenantKey = "integration-tenant-retry";
  const workspaceKey = "integration-workspace-retry";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string; status: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "broken.json",
      mediaType: "application/json",
      sourceDocument: "{\"booklets\":[]}"
    }
  });

  const failedImport = await requestJson<{
    importJob: {
      importJobId: string;
      sourcePackageId: string;
      status: string;
      diagnostics: Array<{ code: string }>;
    };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  assert.equal(failedImport.status, 201);
  assert.equal(failedImport.body.importJob.status, "failed");
  assert.equal(
    failedImport.body.importJob.diagnostics[0]?.code,
    "source_document_runtime_structure_invalid"
  );
  assert.equal(failedImport.body.stagedContentRelease, null);

  const fixedSourceDocument = {
    booklets: [
      {
        bookletKey: "booklet:fixed",
        title: "Fixed",
        units: [{ unitKey: "unit-fixed", title: "Fixed Unit" }]
      }
    ]
  };
  const persistedFixedSourceDocument = JSON.stringify(fixedSourceDocument, null, 2);
  const retriedImport = await requestJson<{
    sourcePackage: {
      sourcePackageId: string;
      fileName: string;
      mediaType: string;
      status: string;
    };
    importJob: { importJobId: string; sourcePackageId: string; status: string };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${sourcePackage.body.sourcePackage.sourcePackageId}/retry-import`,
    {
      method: "POST",
      body: {
        fileName: "fixed.json",
        mediaType: "application/json",
        sourceDocument: fixedSourceDocument
      }
    }
  );

  assert.equal(retriedImport.status, 200);
  assert.equal(retriedImport.body.sourcePackage.status, "accepted");
  assert.equal(retriedImport.body.importJob.status, "completed");
  assert.ok(retriedImport.body.stagedContentRelease?.contentReleaseId);

  const acceptedSourcePackages = await requestJson<{
    items: Array<{
      sourcePackage: {
        sourcePackageId: string;
        fileName: string;
        mediaType: string;
        status: string;
        sourceDocument: string | null;
      };
      fileType: string;
      latestImportJob: { status: string } | null;
      fileSizeBytes: number | null;
      downloadAvailable: boolean;
      importJobCount: number;
      contentReleaseCount: number;
      canDelete: boolean;
      blockingDependencyCount: number;
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages?status=accepted&fileType=Package&mediaType=application%2Fjson&fileName=fixed.json&latestImportStatus=completed&limit=1`
  );

  assert.equal(acceptedSourcePackages.status, 200);
  assert.equal(acceptedSourcePackages.body.items.length, 1);
  assert.equal(
    acceptedSourcePackages.body.items[0]?.sourcePackage.sourcePackageId,
    sourcePackage.body.sourcePackage.sourcePackageId
  );
  assert.equal(
    acceptedSourcePackages.body.items[0]?.sourcePackage.sourceDocument,
    null
  );
  assert.equal(acceptedSourcePackages.body.items[0]?.fileType, "Package");
  assert.equal(
    acceptedSourcePackages.body.items[0]?.latestImportJob?.status,
    "completed"
  );
  assert.equal(
    acceptedSourcePackages.body.items[0]?.fileSizeBytes,
    Buffer.byteLength(persistedFixedSourceDocument)
  );
  assert.equal(acceptedSourcePackages.body.items[0]?.downloadAvailable, true);
  assert.equal(acceptedSourcePackages.body.items[0]?.importJobCount, 2);
  assert.equal(acceptedSourcePackages.body.items[0]?.contentReleaseCount, 1);
  assert.equal(acceptedSourcePackages.body.items[0]?.canDelete, true);
  assert.equal(acceptedSourcePackages.body.items[0]?.blockingDependencyCount, 0);

  const sourcePackageDownload = await fetch(
    `${baseUrl}/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${sourcePackage.body.sourcePackage.sourcePackageId}/download`
  );
  assert.equal(sourcePackageDownload.status, 200);
  assert.equal(sourcePackageDownload.headers.get("content-type"), "application/json");
  assert.match(
    sourcePackageDownload.headers.get("content-disposition") ?? "",
    /attachment; filename="fixed\.json"; filename\*=UTF-8''fixed\.json/
  );
  assert.equal(
    Number(sourcePackageDownload.headers.get("content-length")),
    Buffer.byteLength(persistedFixedSourceDocument)
  );
  assert.equal(await sourcePackageDownload.text(), persistedFixedSourceDocument);

  const sourcePackagesCsv = await requestText(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/source-packages.csv?status=accepted&fileType=Package&mediaType=application%2Fjson&fileName=fixed.json&latestImportStatus=completed&limit=1`
  );

  assert.equal(sourcePackagesCsv.status, 200);
  assert.equal(sourcePackagesCsv.contentType, "text/csv; charset=utf-8");
  assert.match(
    sourcePackagesCsv.body,
    /^tenantKey,workspaceKey,sourcePackageId,fileName,fileType,mediaType,status,uploadedAt,bookletCount,unitCount,hasSourceDocument,fileSizeBytes,downloadAvailable,importJobCount,contentReleaseCount,canDelete,blockingDependencyCount,latestImportJobId,latestImportStatus,latestImportCreatedAt,latestImportFinishedAt,latestImportDiagnosticCount\n/
  );
  assert.match(
    sourcePackagesCsv.body,
    new RegExp(
      `"${tenantKey}","${workspaceKey}","${sourcePackage.body.sourcePackage.sourcePackageId}","fixed.json","Package","application/json","accepted","[^"]+","0","0","true","${Buffer.byteLength(persistedFixedSourceDocument)}","true","2","1","true","0","${retriedImport.body.importJob.importJobId}","completed","[^"]+","[^"]+","0"`
    )
  );

  const failedImportJobs = await requestJson<{
    items: Array<{ importJob: { importJobId: string; status: string } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs?status=failed&sourcePackageId=${sourcePackage.body.sourcePackage.sourcePackageId}`
  );

  assert.equal(failedImportJobs.status, 200);
  assert.equal(failedImportJobs.body.items.length, 1);
  assert.equal(
    failedImportJobs.body.items[0]?.importJob.importJobId,
    failedImport.body.importJob.importJobId
  );

  const failedImportJobsCsv = await requestText(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/import-jobs.csv?status=failed&sourcePackageId=${sourcePackage.body.sourcePackage.sourcePackageId}&limit=1`
  );

  assert.equal(failedImportJobsCsv.status, 200);
  assert.equal(failedImportJobsCsv.contentType, "text/csv; charset=utf-8");
  assert.match(
    failedImportJobsCsv.body,
    /^tenantKey,workspaceKey,importJobId,sourcePackageId,sourceFileName,sourceMediaType,status,createdAt,finishedAt,diagnosticCount,diagnosticSeverities,diagnosticCodes,diagnosticMessages\n/
  );
  assert.match(
    failedImportJobsCsv.body,
    new RegExp(
      `"${tenantKey}","${workspaceKey}","${failedImport.body.importJob.importJobId}","${sourcePackage.body.sourcePackage.sourcePackageId}","fixed.json","application/json","failed","[^"]+","[^"]+","1","error","source_document_runtime_structure_invalid","[^"]+"`
    )
  );

  const limitedImportJobs = await requestJson<{ items: unknown[] }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs?sourcePackageId=${sourcePackage.body.sourcePackage.sourcePackageId}&limit=1`
  );

  assert.equal(limitedImportJobs.status, 200);
  assert.equal(limitedImportJobs.body.items.length, 1);

  const stagedContentReleases = await requestJson<{
    items: Array<{
      contentRelease: { contentReleaseId: string; status: string };
      importJob: { importJobId: string } | null;
      sourcePackage: { sourcePackageId: string } | null;
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases?status=staged&sourcePackageId=${sourcePackage.body.sourcePackage.sourcePackageId}&importJobId=${retriedImport.body.importJob.importJobId}&limit=1`
  );

  assert.equal(stagedContentReleases.status, 200);
  assert.equal(stagedContentReleases.body.items.length, 1);
  assert.equal(
    stagedContentReleases.body.items[0]?.contentRelease.contentReleaseId,
    retriedImport.body.stagedContentRelease.contentReleaseId
  );
  assert.equal(
    stagedContentReleases.body.items[0]?.sourcePackage?.sourcePackageId,
    sourcePackage.body.sourcePackage.sourcePackageId
  );

  const stagedContentReleasesCsv = await requestText(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/content-releases.csv?status=staged&sourcePackageId=${sourcePackage.body.sourcePackage.sourcePackageId}&importJobId=${retriedImport.body.importJob.importJobId}&limit=1`
  );

  assert.equal(stagedContentReleasesCsv.status, 200);
  assert.equal(stagedContentReleasesCsv.contentType, "text/csv; charset=utf-8");
  assert.match(
    stagedContentReleasesCsv.body,
    /^tenantKey,workspaceKey,contentReleaseId,releaseLabel,status,createdAt,activatedAt,importJobId,importJobStatus,sourcePackageId,sourceFileName,sourceMediaType,bookletCount,unitCount,participantSessionCount,openTestRunCount\n/
  );
  assert.match(
    stagedContentReleasesCsv.body,
    new RegExp(
      `"${tenantKey}","${workspaceKey}","${retriedImport.body.stagedContentRelease.contentReleaseId}","[^"]+","staged","[^"]+","","${retriedImport.body.importJob.importJobId}","completed","${sourcePackage.body.sourcePackage.sourcePackageId}","fixed.json","application/json","1","1","0","0"`
    )
  );

  const invalidSourcePackageStatus = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages?status=unsupported`
  );
  assert.equal(invalidSourcePackageStatus.status, 400);
  assert.equal(
    invalidSourcePackageStatus.body.error,
    "source_package_status_invalid"
  );

  const invalidSourcePackageLatestImportStatus = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages?latestImportStatus=unsupported`
  );
  assert.equal(invalidSourcePackageLatestImportStatus.status, 400);
  assert.equal(
    invalidSourcePackageLatestImportStatus.body.error,
    "source_package_latest_import_status_invalid"
  );

  const invalidSourcePackageFileType = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages?fileType=booklet`
  );
  assert.equal(invalidSourcePackageFileType.status, 400);
  assert.equal(
    invalidSourcePackageFileType.body.error,
    "source_package_file_type_invalid"
  );

  const invalidSourcePackageLimit = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages?limit=0`
  );
  assert.equal(invalidSourcePackageLimit.status, 400);
  assert.equal(invalidSourcePackageLimit.body.error, "source_package_limit_invalid");

  const invalidImportJobStatus = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs?status=unsupported`
  );
  assert.equal(invalidImportJobStatus.status, 400);
  assert.equal(invalidImportJobStatus.body.error, "import_job_status_invalid");

  const invalidImportJobLimit = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs?limit=0`
  );
  assert.equal(invalidImportJobLimit.status, 400);
  assert.equal(invalidImportJobLimit.body.error, "import_job_limit_invalid");

  const invalidContentReleaseStatus = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases?status=unsupported`
  );
  assert.equal(invalidContentReleaseStatus.status, 400);
  assert.equal(
    invalidContentReleaseStatus.body.error,
    "content_release_status_invalid"
  );

  const invalidContentReleaseLimit = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases?limit=0`
  );
  assert.equal(invalidContentReleaseLimit.status, 400);
  assert.equal(
    invalidContentReleaseLimit.body.error,
    "content_release_limit_invalid"
  );
}
