import assert from "node:assert/strict";
import {
  productionApiRoutes,
  type GetRuntimeConfigResponse,
  type CreateProofOfWorkChallengeResponse,
  type ParticipantLaunchResponse,
  type ParticipantSignInResponse
} from "@testcenter-rewrite-app/contracts";
import { createInMemoryFirstSliceRepository } from "@testcenter-rewrite-app/memory-store";
import { ProofOfWorkManager } from "../../proof-of-work.js";
import type { IntegrationHttp } from "../http.js";
import { createIsolatedServer, closeServer } from "../servers.js";
import { solveProofOfWork } from "../fixtures/challenge.js";

export async function checkChallengeBinding(): Promise<void> {
  const repository = createInMemoryFirstSliceRepository();
  let now = 1_000;
  const oldSecret = "proof-of-work-old-secret-1234567890";
  const currentSecret = "proof-of-work-current-secret-1234567890";
  const credentials = {
    username: "security.admin",
    password: "correct-secret"
  };
  const oldManager = new ProofOfWorkManager(
    repository,
    {
      enabledScopes: ["admin"],
      maxNumber: 64,
      ttlMs: 1_000,
      currentSecret: oldSecret,
      previousSecret: null
    },
    () => now
  );
  const rotatedChallenge = oldManager.createChallenge({
    scope: "admin",
    credentials
  });
  const rotatedSolution = solveProofOfWork(rotatedChallenge);
  const rotatedManager = new ProofOfWorkManager(
    repository,
    {
      enabledScopes: ["admin"],
      maxNumber: 64,
      ttlMs: 1_000,
      currentSecret,
      previousSecret: oldSecret
    },
    () => now
  );

  await assert.rejects(
    rotatedManager.verify(
      "admin",
      { ...credentials, password: "different-secret" },
      rotatedSolution
    ),
    (error: unknown) =>
      !!error &&
      typeof error === "object" &&
      "errorCode" in error &&
      error.errorCode === "proof_of_work_invalid"
  );
  await rotatedManager.verify("admin", credentials, rotatedSolution);
  await assert.rejects(
    rotatedManager.verify("admin", credentials, rotatedSolution),
    (error: unknown) =>
      !!error &&
      typeof error === "object" &&
      "errorCode" in error &&
      error.errorCode === "proof_of_work_replayed"
  );

  const expiringChallenge = rotatedManager.createChallenge({
    scope: "admin",
    credentials
  });
  now += 1_000;
  await assert.rejects(
    rotatedManager.verify(
      "admin",
      credentials,
      solveProofOfWork(expiringChallenge)
    ),
    (error: unknown) =>
      !!error &&
      typeof error === "object" &&
      "errorCode" in error &&
      error.errorCode === "proof_of_work_expired"
  );

  const withoutPreviousKey = new ProofOfWorkManager(repository, {
    enabledScopes: ["admin"],
    maxNumber: 64,
    ttlMs: 1_000,
    currentSecret,
    previousSecret: null
  });
  const legacyChallenge = oldManager.createChallenge({
    scope: "admin",
    credentials
  });
  await assert.rejects(
    withoutPreviousKey.verify(
      "admin",
      credentials,
      solveProofOfWork(legacyChallenge)
    ),
    (error: unknown) =>
      !!error &&
      typeof error === "object" &&
      "errorCode" in error &&
      error.errorCode === "proof_of_work_invalid"
  );
}

export async function checkAdminChallenges(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const requestedStore = process.env.FIRST_SLICE_STORE;
  const isolatedStore =
    requestedStore === "file" ||
    requestedStore === "sqlite"
      ? requestedStore
      : "memory";
  const isolatedEnvironment: Record<string, string> = {
    FIRST_SLICE_STORE: isolatedStore,
    FIRST_SLICE_ADMIN_LOGIN_MAX_FAILURES: "3",
    FIRST_SLICE_ADMIN_LOGIN_FAILURE_WINDOW_MS: "1000",
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: "admin",
    FIRST_SLICE_PROOF_OF_WORK_SECRET:
      "integration-proof-of-work-secret-1234567890",
    FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER: "64",
    FIRST_SLICE_PROOF_OF_WORK_TTL_MS: "30000"
  };
  if (isolatedStore === "file") {
    isolatedEnvironment.FIRST_SLICE_FILE = `${
      process.env.FIRST_SLICE_FILE ?? ".data/first-slice.json"
    }.${process.pid}.proof-of-work`;
  }
  if (isolatedStore === "sqlite") {
    isolatedEnvironment.FIRST_SLICE_SQLITE_FILE = `${
      process.env.FIRST_SLICE_SQLITE_FILE ?? ".data/first-slice.sqlite"
    }.${process.pid}.proof-of-work.sqlite`;
  }
  const isolated = await createIsolatedServer(isolatedEnvironment);
  const credentials = {
    username: `protected.admin.${process.pid}.${Date.now()}`,
    password: "correct-admin-secret"
  };
  const createChallenge = async (password: string) => {
    const response = await requestJsonAt<CreateProofOfWorkChallengeResponse>(
      isolated.baseUrl,
      productionApiRoutes.system.createProofOfWorkChallenge,
      {
        method: "POST",
        body: {
          scope: "admin",
          credentials: { username: credentials.username, password }
        }
      }
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    return solveProofOfWork(response.body);
  };

  try {
    const config = await requestJsonAt<GetRuntimeConfigResponse>(
      isolated.baseUrl,
      productionApiRoutes.system.getRuntimeConfig
    );
    assert.deepEqual(config.body.runtimeConfig.proofOfWork.enabledScopes, [
      "admin"
    ]);
    assert.equal(config.body.runtimeConfig.proofOfWork.maxNumber, 64);
    assert.equal(
      JSON.stringify(config.body).includes(
        "integration-proof-of-work-secret-1234567890"
      ),
      false
    );

    const bootstrap = await requestJsonAt(
      isolated.baseUrl,
      productionApiRoutes.admin.bootstrap,
      { method: "POST", body: credentials }
    );
    assert.equal(bootstrap.status, 201);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const missing = await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        productionApiRoutes.admin.signIn,
        { method: "POST", body: credentials }
      );
      assert.equal(missing.status, 400);
      assert.equal(missing.body.error, "proof_of_work_required");
    }

    const emptyPasswordMissingProof = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      {
        method: "POST",
        body: { username: credentials.username, password: "" }
      }
    );
    assert.equal(emptyPasswordMissingProof.status, 400);
    assert.equal(
      emptyPasswordMissingProof.body.error,
      "proof_of_work_required"
    );

    const emptyPassword = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      {
        method: "POST",
        body: {
          username: credentials.username,
          password: "",
          proofOfWork: { admin: await createChallenge("") }
        }
      }
    );
    assert.equal(emptyPassword.status, 401);
    assert.equal(emptyPassword.body.error, "admin_credentials_invalid");

    const wrongPassword = "wrong-admin-secret";
    const rejected = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      {
        method: "POST",
        body: {
          username: credentials.username,
          password: wrongPassword,
          proofOfWork: { admin: await createChallenge(wrongPassword) }
        }
      }
    );
    assert.equal(rejected.status, 401);
    assert.equal(rejected.body.error, "admin_credentials_invalid");

    const solution = await createChallenge(credentials.password);
    const accepted = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      {
        method: "POST",
        body: { ...credentials, proofOfWork: { admin: solution } }
      }
    );
    assert.equal(accepted.status, 200);
    assert.ok(accepted.body.sessionToken);

    const replayed = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      {
        method: "POST",
        body: { ...credentials, proofOfWork: { admin: solution } }
      }
    );
    assert.equal(replayed.status, 409);
    assert.equal(replayed.body.error, "proof_of_work_replayed");
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkRequiredChallenges(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false",
    FIRST_SLICE_PARTICIPANT_LOGIN_MAX_FAILURES: "2",
    FIRST_SLICE_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS: "30000",
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: "participant",
    FIRST_SLICE_PROOF_OF_WORK_SECRET:
      "participant-proof-of-work-secret-1234567890",
    FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER: "64",
    FIRST_SLICE_PROOF_OF_WORK_TTL_MS: "30000"
  });
  const credentials = {
    tenantKey: "demo-tenant",
    workspaceKey: "demo-workspace",
    loginKey: "proof-protected-participant",
    groupKey: "group:proof-protected"
  };
  const createChallenge = async (password: string | undefined) => {
    const response = await requestJsonAt<CreateProofOfWorkChallengeResponse>(
      isolated.baseUrl,
      productionApiRoutes.system.createProofOfWorkChallenge,
      {
        method: "POST",
        body: {
          scope: "participant",
          credentials: { ...credentials, password }
        }
      }
    );
    assert.equal(response.status, 200);
    return solveProofOfWork(response.body);
  };

  try {
    const roster = await requestJsonAt(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster",
      {
        method: "POST",
        body: {
          rosterText: [
            "loginKey,groupKey,bookletKey,pw",
            "proof-protected-participant,group:proof-protected,booklet:demo,correct-participant-secret"
          ].join("\n")
        }
      }
    );
    assert.equal(roster.status, 201);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const missingProof = await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        productionApiRoutes.participant.signIn,
        { method: "POST", body: credentials }
      );
      assert.equal(missingProof.status, 400);
      assert.equal(missingProof.body.error, "proof_of_work_required");
    }

    const invalidPassword = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.participant.signIn,
      {
        method: "POST",
        body: {
          ...credentials,
          proofOfWork: {
            participant: await createChallenge(undefined)
          }
        }
      }
    );
    assert.equal(invalidPassword.status, 401);
    assert.equal(invalidPassword.body.error, "participant_password_invalid");

    const password = "correct-participant-secret";
    const accepted = await requestJsonAt<{
      participantSession: { loginKey: string };
    }>(isolated.baseUrl, productionApiRoutes.participant.signIn, {
      method: "POST",
      body: {
        ...credentials,
        password,
        proofOfWork: {
          participant: await createChallenge(password)
        }
      }
    });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.body.participantSession.loginKey, credentials.loginKey);
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkSecondCodeProof(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
    REQUIRE_LOGIN_PASSWORD: "false",
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: "second_code",
    FIRST_SLICE_PROOF_OF_WORK_SECRET: "owned-canonical-second-code-proof-test-secret",
    FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER: "64",
    FIRST_SLICE_PROOF_OF_WORK_TTL_MS: "30000"
  });
  const credentials = {
    tenantKey: "demo-tenant", workspaceKey: "demo-workspace",
    loginKey: "owned-second-code", groupKey: "group:owned-second-code", participantCode: "OwnedCode"
  };
  const bookletKey = "booklet:demo";
  const post = <T>(path: string, body: unknown, headers?: Record<string, string>) =>
    requestJsonAt<T>(isolated.baseUrl, path, { method: "POST", body, headers });

  try {
    const admin = await post<{ sessionToken: string }>(productionApiRoutes.admin.signIn, {
      username: "demo-admin", password: "demo-admin-password"
    });
    assert.equal(admin.status, 200);
    const rosterText = `<Testtakers>
      <Group id="${credentials.groupKey}">
        <Login name="${credentials.loginKey}" mode="run-hot-return">
          <Booklet codes="${credentials.participantCode}">${bookletKey}</Booklet>
        </Login>
      </Group>
    </Testtakers>`;
    const roster = await post<{ importedCount: number }>(
      `/api/v1/tenants/${credentials.tenantKey}/workspaces/${credentials.workspaceKey}/participant-roster`,
      { rosterText },
      { authorization: `Bearer ${admin.body.sessionToken}` }
    );
    assert.equal(roster.status, 201);
    assert.equal(roster.body.importedCount, 1);

    const createProof = async () => {
      const challenge = await post<CreateProofOfWorkChallengeResponse>(
        productionApiRoutes.system.createProofOfWorkChallenge, { scope: "second_code", credentials }
      );
      assert.equal(challenge.status, 200);
      return { second_code: solveProofOfWork(challenge.body) };
    };

    const missing = await post<{ error: string }>(productionApiRoutes.participant.signIn, credentials);
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error, "proof_of_work_required");
    const signedIn = await post<ParticipantSignInResponse>(productionApiRoutes.participant.signIn, {
      ...credentials, proofOfWork: await createProof()
    });
    assert.equal(signedIn.status, 200);
    assert.equal(signedIn.body.participantSession.loginKey, credentials.loginKey);
    assert.equal(signedIn.body.participantSession.participantCode, credentials.participantCode);
    assert.deepEqual(signedIn.body.booklets.map(booklet => booklet.bookletKey), [bookletKey]);

    const launched = await post<ParticipantLaunchResponse>(productionApiRoutes.participant.launch, {
      ...credentials, bookletKey, proofOfWork: await createProof()
    });
    assert.equal(launched.status, 200);
    assert.equal(launched.body.participantSession.participantSessionId, signedIn.body.participantSession.participantSessionId);
    assert.equal(launched.body.testRun.bookletKey, bookletKey);
    assert.equal(launched.body.testRun.status, "running");
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkDisabledChallenges(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: "",
    FIRST_SLICE_PROOF_OF_WORK_SECRET: ""
  });
  const credentials = {
    username: `disabled.proof.${process.pid}.${Date.now()}`,
    password: "disabled-proof-admin-secret"
  };
  try {
    const bootstrap = await requestJsonAt(
      isolated.baseUrl,
      productionApiRoutes.admin.bootstrap,
      { method: "POST", body: credentials }
    );
    assert.equal(bootstrap.status, 201);
    const signIn = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      { method: "POST", body: credentials }
    );
    assert.equal(signIn.status, 200);
    assert.ok(signIn.body.sessionToken);

    const challenge = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.system.createProofOfWorkChallenge,
      {
        method: "POST",
        body: { scope: "admin", credentials }
      }
    );
    assert.equal(challenge.status, 409);
    assert.equal(challenge.body.error, "proof_of_work_scope_disabled");
  } finally {
    await closeServer(isolated.server);
  }
}
