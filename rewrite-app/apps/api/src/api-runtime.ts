import { OriginalSessionProof } from "./original-session-proof.js";
import { ProofOfWorkManager } from "./proof-of-work.js";
import { parsePublicNativeApiBaseUrl } from "./public-native-api-base-url.js";
import { createRequestLifecycle } from "./request-lifecycle.js";
import { runtimeErrorDetails } from "./runtime-error-details.js";
import { createRuntimeMetrics, recordRuntimeOperationalEvent } from "./runtime-metrics.js";
import { resolveStoreKind, bootstrapLocalDemoState, createRepositoryFromEnvironment } from "./runtime-storage.js";
import { verifySystemCheckMediaIngress } from "./system-check-media-ingress.js";
import { parseSystemCheckMedia } from "./system-check-media.js";
import {
  createFirstSliceServices,
  prepareOriginalXmlSchemaValidator,
  originalXmlSchemaPolicy,
  originalXmlSchemaVersions,
  type XmlSchemaProfile,
  type FirstSliceRepository
} from "@testcenter-rewrite-app/application";
import {
  type RuntimeOperationalEvent,
  proofOfWorkScopes,
  type ProofOfWorkScope,
  adminPasswordPolicy,
  getAdminPasswordPolicyViolation
} from "@testcenter-rewrite-app/contracts";
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";

const parseIntegerEnvironmentValue = (
  envKey: string,
  fallbackValue: number
): number => {
  const rawValue = process.env[envKey];
  if (rawValue == null || rawValue === "") {
    return fallbackValue;
  }

  const normalizedValue = rawValue.trim();
  if (!/^\d+$/.test(normalizedValue)) {
    throw new Error(`${envKey} must be a non-negative integer.`);
  }

  const parsedValue = Number.parseInt(normalizedValue, 10);
  if (!Number.isSafeInteger(parsedValue)) {
    throw new Error(`${envKey} must be a non-negative integer.`);
  }

  return parsedValue;
};

const parsePortEnvironmentValue = (
  envKey: string,
  fallbackValue: number
): number => {
  const parsedValue = parsePositiveIntegerEnvironmentValue(envKey, fallbackValue);
  if (parsedValue > 65_535) {
    throw new Error(`${envKey} must be between 1 and 65535.`);
  }

  return parsedValue;
};

const parsePositiveIntegerEnvironmentValue = (
  envKey: string,
  fallbackValue: number
): number => {
  const parsedValue = parseIntegerEnvironmentValue(envKey, fallbackValue);
  if (parsedValue < 1) {
    throw new Error(`${envKey} must be a positive integer.`);
  }

  return parsedValue;
};

const parseBooleanEnvironmentFlag = (
  envKey: string,
  fallbackValue = false
): boolean => {
  const rawValue = process.env[envKey];
  if (rawValue == null || rawValue === "") {
    return fallbackValue;
  }

  const normalizedValue = rawValue.trim().toLowerCase();
  if (["1", "true", "yes", "on", "required"].includes(normalizedValue)) {
    return true;
  }
  if (["0", "false", "no", "off", "optional"].includes(normalizedValue)) {
    return false;
  }

  throw new Error(
    `${envKey} must be a boolean flag like true/false, yes/no, on/off, or required/optional.`
  );
};

const parseProofOfWorkScopes = (): ProofOfWorkScope[] => {
  const rawValue = process.env.FIRST_SLICE_PROOF_OF_WORK_SCOPES?.trim();
  if (!rawValue) {
    return [];
  }
  const supportedScopes = new Set<string>(proofOfWorkScopes);
  const resolvedScopes = new Set<ProofOfWorkScope>();
  for (const candidate of rawValue.split(/[\s,]+/u).filter(Boolean)) {
    if (!supportedScopes.has(candidate)) {
      throw new Error(
        `FIRST_SLICE_PROOF_OF_WORK_SCOPES contains unsupported scope '${candidate}'. Supported scopes are ${proofOfWorkScopes.join(
          ", "
        )}.`
      );
    }
    resolvedScopes.add(candidate as ProofOfWorkScope);
  }
  return proofOfWorkScopes.filter(scope => resolvedScopes.has(scope));
};

const validateProofOfWorkSecret = (
  environmentKey: string,
  value: string | undefined
): string | null => {
  if (value === undefined || value === "") {
    return null;
  }
  if (value.length < MINIMUM_PROOF_OF_WORK_SECRET_LENGTH) {
    throw new Error(
      `${environmentKey} must contain at least ${MINIMUM_PROOF_OF_WORK_SECRET_LENGTH} characters.`
    );
  }
  return value;
};

const MAXIMUM_BOOTSTRAP_ADMIN_SECRET_FILE_BYTES = 4_096;

type BootstrapAdminConfig = {
  username: string;
  displayName?: string;
  password: string;
};

const readBootstrapAdminConfig = async (): Promise<BootstrapAdminConfig | null> => {
  const username = process.env.FIRST_SLICE_BOOTSTRAP_ADMIN_USERNAME?.trim() ?? "";
  const passwordFile =
    process.env.FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE?.trim() ?? "";
  if (!username && !passwordFile) {
    return null;
  }
  if (!username || !passwordFile) {
    throw new Error(
      "FIRST_SLICE_BOOTSTRAP_ADMIN_USERNAME and FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE must be configured together."
    );
  }

  const passwordFileStat = await stat(passwordFile).catch(error => {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE is not readable: ${message}`
    );
  });
  if (!passwordFileStat.isFile()) {
    throw new Error(
      "FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE must reference a regular file."
    );
  }
  if (
    passwordFileStat.size < 1 ||
    passwordFileStat.size > MAXIMUM_BOOTSTRAP_ADMIN_SECRET_FILE_BYTES
  ) {
    throw new Error(
      `FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE must contain between 1 and ${MAXIMUM_BOOTSTRAP_ADMIN_SECRET_FILE_BYTES} bytes.`
    );
  }

  const passwordBytes = await readFile(passwordFile).catch(error => {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE is not readable: ${message}`
    );
  });
  let password: string;
  try {
    password = new TextDecoder("utf-8", { fatal: true })
      .decode(passwordBytes)
      .replace(/\r?\n$/u, "");
  } catch {
    throw new Error(
      "FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE must contain valid UTF-8."
    );
  }
  if (!password) {
    throw new Error(
      "FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE must contain a non-empty password."
    );
  }

  const displayName =
    process.env.FIRST_SLICE_BOOTSTRAP_ADMIN_DISPLAY_NAME?.trim() || undefined;
  return {
    username,
    ...(displayName ? { displayName } : {}),
    password
  };
};
const DEFAULT_SHUTDOWN_DRAIN_DELAY_MS = 1_000;
const DEFAULT_MAX_JSON_BODY_BYTES = 1_048_576;
const DEFAULT_MAX_SOURCE_PACKAGE_JSON_BODY_BYTES = 72 * 1024 * 1024;
const DEFAULT_MAX_PARTICIPANT_PROGRESS_JSON_BODY_BYTES = 64 * 1024 * 1024;
const DEFAULT_HTTP_HEADERS_TIMEOUT_MS = 60_000;
const DEFAULT_HTTP_REQUEST_TIMEOUT_MS = 120_000;
const DEFAULT_HTTP_KEEP_ALIVE_TIMEOUT_MS = 5_000;
const DEFAULT_ADMIN_LOGIN_MAX_FAILURES = 5;
const DEFAULT_PROOF_OF_WORK_MAX_NUMBER = 1_000_000;
const DEFAULT_PROOF_OF_WORK_TTL_MS = 120_000;
const MINIMUM_PROOF_OF_WORK_SECRET_LENGTH = 32;
const MAXIMUM_PROOF_OF_WORK_MAX_NUMBER = 10_000_000;
const MINIMUM_PROOF_OF_WORK_TTL_MS = 1_000;
const MAXIMUM_PROOF_OF_WORK_TTL_MS = 600_000;
const DEFAULT_ADMIN_LOGIN_FAILURE_WINDOW_MS = 30 * 60 * 1_000;
const DEFAULT_PARTICIPANT_LOGIN_MAX_FAILURES = 5;
const DEFAULT_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS = 30 * 60 * 1_000;
export type BugReportSubmissionWindow = {
  startedAt: number;
  count: number;
};
export type ProductionApiServerOptions = {
  originalSessionErrorId?: () => string;
  decorateRepository?: (repository: FirstSliceRepository) => FirstSliceRepository;
};
function adminPasswordSettings() {
  const adminPasswordMinimumLength = parsePositiveIntegerEnvironmentValue(
    "FIRST_SLICE_ADMIN_PASSWORD_MIN_LENGTH",
    adminPasswordPolicy.minimumLength
  );
  if (adminPasswordMinimumLength > adminPasswordPolicy.maximumLength) {
    throw new Error(
      `FIRST_SLICE_ADMIN_PASSWORD_MIN_LENGTH must be between 1 and ${adminPasswordPolicy.maximumLength}.`
    );
  }
  const adminPasswordPattern =
    process.env.FIRST_SLICE_ADMIN_PASSWORD_PATTERN ??
    adminPasswordPolicy.pattern;
  if (
    adminPasswordPattern.length < 1 ||
    adminPasswordPattern.length > 1_024
  ) {
    throw new Error(
      "FIRST_SLICE_ADMIN_PASSWORD_PATTERN must contain between 1 and 1024 characters."
    );
  }
  try {
    new RegExp(adminPasswordPattern);
  } catch {
    throw new Error(
      "FIRST_SLICE_ADMIN_PASSWORD_PATTERN must be a valid JavaScript regular expression."
    );
  }
  const configuredAdminPasswordPolicy = {
    minimumLength: adminPasswordMinimumLength,
    maximumLength: adminPasswordPolicy.maximumLength,
    pattern: adminPasswordPattern
  };
  return configuredAdminPasswordPolicy;
}

function proofSettings() {
  const proofOfWorkEnabledScopes = parseProofOfWorkScopes();
  const proofOfWorkCurrentSecret = validateProofOfWorkSecret(
    "FIRST_SLICE_PROOF_OF_WORK_SECRET",
    process.env.FIRST_SLICE_PROOF_OF_WORK_SECRET
  );
  const proofOfWorkPreviousSecret = validateProofOfWorkSecret(
    "FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET",
    process.env.FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET
  );
  if (proofOfWorkEnabledScopes.length > 0 && !proofOfWorkCurrentSecret) {
    throw new Error(
      "FIRST_SLICE_PROOF_OF_WORK_SECRET is required when proof-of-work scopes are enabled."
    );
  }
  if (proofOfWorkPreviousSecret && !proofOfWorkCurrentSecret) {
    throw new Error(
      "FIRST_SLICE_PROOF_OF_WORK_SECRET is required when FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET is configured."
    );
  }
  if (
    proofOfWorkCurrentSecret &&
    proofOfWorkPreviousSecret === proofOfWorkCurrentSecret
  ) {
    throw new Error(
      "FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET must differ from FIRST_SLICE_PROOF_OF_WORK_SECRET."
    );
  }
  const proofOfWorkMaxNumber = parsePositiveIntegerEnvironmentValue(
    "FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER",
    DEFAULT_PROOF_OF_WORK_MAX_NUMBER
  );
  if (proofOfWorkMaxNumber > MAXIMUM_PROOF_OF_WORK_MAX_NUMBER) {
    throw new Error(
      `FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER must be between 1 and ${MAXIMUM_PROOF_OF_WORK_MAX_NUMBER}.`
    );
  }
  const proofOfWorkTtlMs = parsePositiveIntegerEnvironmentValue(
    "FIRST_SLICE_PROOF_OF_WORK_TTL_MS",
    DEFAULT_PROOF_OF_WORK_TTL_MS
  );
  if (
    proofOfWorkTtlMs < MINIMUM_PROOF_OF_WORK_TTL_MS ||
    proofOfWorkTtlMs > MAXIMUM_PROOF_OF_WORK_TTL_MS
  ) {
    throw new Error(
      `FIRST_SLICE_PROOF_OF_WORK_TTL_MS must be between ${MINIMUM_PROOF_OF_WORK_TTL_MS} and ${MAXIMUM_PROOF_OF_WORK_TTL_MS}.`
    );
  }
  return {
    enabledScopes: proofOfWorkEnabledScopes,
    maxNumber: proofOfWorkMaxNumber,
    ttlMs: proofOfWorkTtlMs,
    currentSecret: proofOfWorkCurrentSecret,
    previousSecret: proofOfWorkPreviousSecret
  };
}

async function bootstrapSettings(
  requireLoginPassword: boolean,
  configuredAdminPasswordPolicy: ReturnType<typeof adminPasswordSettings>
) {
  const demoBootstrapEnabled = parseBooleanEnvironmentFlag(
    "FIRST_SLICE_BOOTSTRAP_DEMO",
    false
  );
  if (requireLoginPassword && demoBootstrapEnabled) {
    throw new Error(
      "REQUIRE_LOGIN_PASSWORD cannot be combined with FIRST_SLICE_BOOTSTRAP_DEMO: the demo login is passwordless."
    );
  }
  const bootstrapAdmin = await readBootstrapAdminConfig();
  if (demoBootstrapEnabled && bootstrapAdmin) {
    throw new Error(
      "FIRST_SLICE_BOOTSTRAP_DEMO cannot be combined with secret-file administrator bootstrap."
    );
  }
  if (bootstrapAdmin) {
    const bootstrapPasswordViolation = getAdminPasswordPolicyViolation(
      bootstrapAdmin.password,
      configuredAdminPasswordPolicy
    );
    if (bootstrapPasswordViolation) {
      throw new Error(
        `Bootstrap administrator password violates the configured ${bootstrapPasswordViolation.replaceAll("_", " ")} policy.`
      );
    }
  }
  return { bootstrapAdmin, demoBootstrapEnabled };
}

function bugReportSettings() {
  const bugReportGithubRepository =
    process.env.BUG_REPORT_GITHUB_REPOSITORY?.trim() || null;
  const bugReportGithubToken = process.env.BUG_REPORT_GITHUB_TOKEN?.trim() || null;
  if (
    bugReportGithubRepository &&
    !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(bugReportGithubRepository)
  ) {
    throw new Error(
      "BUG_REPORT_GITHUB_REPOSITORY must use the 'owner/repository' format."
    );
  }
  return { bugReportGithubRepository, bugReportGithubToken };
}

async function xmlSettings() {
  const xmlSchemaProfile = process.env.FIRST_SLICE_XML_SCHEMA_PROFILE?.trim() || "original-19";
  if (!["original-19", "legacy-compatibility"].includes(xmlSchemaProfile)) {
    throw Error("FIRST_SLICE_XML_SCHEMA_PROFILE must be original-19 or legacy-compatibility.");
  }
  const originalXmlSchemaValidator = xmlSchemaProfile === "original-19"
    ? await prepareOriginalXmlSchemaValidator(
        resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || ".data/original-xml-schemas"),
        parseBooleanEnvironmentFlag("FIRST_SLICE_XML_SCHEMA_DOWNLOAD", true)
      )
    : undefined;
  return { xmlSchemaProfile: xmlSchemaProfile as XmlSchemaProfile, originalXmlSchemaValidator };
}

export const createApiRuntime = async (options: ProductionApiServerOptions = {}) => {
  const requestLifecycle = createRequestLifecycle();
  const store = resolveStoreKind();
  const configuredPort = parsePortEnvironmentValue("PORT", 4310);
  const shutdownDrainDelayMs = parseIntegerEnvironmentValue(
    "SHUTDOWN_DRAIN_DELAY_MS",
    DEFAULT_SHUTDOWN_DRAIN_DELAY_MS
  );
  const maxJsonBodyBytes = parsePositiveIntegerEnvironmentValue(
    "FIRST_SLICE_MAX_JSON_BODY_BYTES",
    DEFAULT_MAX_JSON_BODY_BYTES
  );
  const maxSourcePackageJsonBodyBytes = parsePositiveIntegerEnvironmentValue(
    "FIRST_SLICE_MAX_SOURCE_PACKAGE_JSON_BODY_BYTES",
    DEFAULT_MAX_SOURCE_PACKAGE_JSON_BODY_BYTES
  );
  const maxParticipantProgressJsonBodyBytes =
    parsePositiveIntegerEnvironmentValue(
      "FIRST_SLICE_MAX_PARTICIPANT_PROGRESS_JSON_BODY_BYTES",
      DEFAULT_MAX_PARTICIPANT_PROGRESS_JSON_BODY_BYTES
    );
  const httpHeadersTimeoutMs = parsePositiveIntegerEnvironmentValue(
    "HTTP_HEADERS_TIMEOUT_MS",
    DEFAULT_HTTP_HEADERS_TIMEOUT_MS
  );
  const httpRequestTimeoutMs = parsePositiveIntegerEnvironmentValue(
    "HTTP_REQUEST_TIMEOUT_MS",
    DEFAULT_HTTP_REQUEST_TIMEOUT_MS
  );
  const httpKeepAliveTimeoutMs = parsePositiveIntegerEnvironmentValue(
    "HTTP_KEEP_ALIVE_TIMEOUT_MS",
    DEFAULT_HTTP_KEEP_ALIVE_TIMEOUT_MS
  );
  const operatorAuthRequired = parseBooleanEnvironmentFlag(
    "FIRST_SLICE_OPERATOR_AUTH_REQUIRED",
    false
  );
  const hstsEnabled = parseBooleanEnvironmentFlag(
    "FIRST_SLICE_HSTS_ENABLED",
    false
  );
  const publicNativeApiBaseUrl = parsePublicNativeApiBaseUrl(process.env.FIRST_SLICE_PUBLIC_NATIVE_API_BASE_URL);
  const originalUiVersion = process.env.FIRST_SLICE_ORIGINAL_UI_VERSION?.trim() || undefined;
  if (originalUiVersion !== undefined && originalUiVersion !== "19.0" && originalUiVersion !== "19.2") {
    throw new Error("FIRST_SLICE_ORIGINAL_UI_VERSION must be 19.0 or 19.2 when set.");
  }
  const systemCheckMedia = parseSystemCheckMedia(process.env.FIRST_SLICE_SYSTEM_CHECK_MEDIA);
  if (systemCheckMedia) await verifySystemCheckMediaIngress(systemCheckMedia);
  const adminLoginMaxFailures = parsePositiveIntegerEnvironmentValue(
    "FIRST_SLICE_ADMIN_LOGIN_MAX_FAILURES",
    DEFAULT_ADMIN_LOGIN_MAX_FAILURES
  );
  const adminLoginFailureWindowMs = parsePositiveIntegerEnvironmentValue(
    "FIRST_SLICE_ADMIN_LOGIN_FAILURE_WINDOW_MS",
    DEFAULT_ADMIN_LOGIN_FAILURE_WINDOW_MS
  );
  const configuredAdminPasswordPolicy = adminPasswordSettings();
  const proof = proofSettings();
  const participantLoginMaxFailures = parsePositiveIntegerEnvironmentValue(
    "FIRST_SLICE_PARTICIPANT_LOGIN_MAX_FAILURES",
    DEFAULT_PARTICIPANT_LOGIN_MAX_FAILURES
  );
  const participantLoginFailureWindowMs = parsePositiveIntegerEnvironmentValue(
    "FIRST_SLICE_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS",
    DEFAULT_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS
  );
  const participantAccessTimeZone =
    process.env.FIRST_SLICE_PARTICIPANT_TIME_ZONE?.trim() || "Europe/Berlin";
  const requireLoginPassword = parseBooleanEnvironmentFlag(
    "REQUIRE_LOGIN_PASSWORD",
    false
  );
  const { bootstrapAdmin, demoBootstrapEnabled } = await bootstrapSettings(requireLoginPassword, configuredAdminPasswordPolicy);
  const { bugReportGithubRepository, bugReportGithubToken } = bugReportSettings();
  const { xmlSchemaProfile, originalXmlSchemaValidator } = await xmlSettings();
  const recentOperationalEvents: RuntimeOperationalEvent[] = [];
  const repositoryConfig = await createRepositoryFromEnvironment({ recentOperationalEvents });
  const repository = options.decorateRepository?.(repositoryConfig.repository) ?? repositoryConfig.repository;
  const proofOfWork = new ProofOfWorkManager(repository, proof);
  const originalSessionProof = new OriginalSessionProof(repository, { ...proof, maxJsonBodyBytes });
  const services = createFirstSliceServices({
    repository,
    adminLoginMaxFailures,
    adminLoginFailureWindowMs,
    adminPasswordPolicy: configuredAdminPasswordPolicy,
    participantAccessTimeZone,
    participantLoginMaxFailures,
    participantLoginFailureWindowMs,
    requireLoginPassword,
    originalUiVersion,
    xmlSchemaProfile,
    originalXmlSchemaValidator
  });

  try {
    if (bootstrapAdmin && (await repository.listAdminUsers()).length === 0) {
      try {
        await services.adminAuth.bootstrapAdminUser(bootstrapAdmin);
      } catch (error) {
        // A second production replica may win the clean-store bootstrap race.
        // Treat the configured operation as complete only after re-reading the
        // exact account and its platform role from the shared store; otherwise
        // preserve the original startup failure, including partial writes.
        const concurrentlyBootstrappedAdmin =
          await repository.getAdminUserByUsername(
            bootstrapAdmin.username.trim().toLowerCase()
          );
        const concurrentlyBootstrappedRoles = concurrentlyBootstrappedAdmin
          ? await repository.listAdminRoleAssignmentsByUserId(
              concurrentlyBootstrappedAdmin.adminUserId
            )
          : [];
        if (
          !concurrentlyBootstrappedAdmin ||
          !concurrentlyBootstrappedRoles.some(
            roleAssignment => roleAssignment.role === "platform_admin"
          )
        ) {
          throw error;
        }
      }
    }

    if (demoBootstrapEnabled) {
      await bootstrapLocalDemoState({ repository, services });
    }

  } catch (error) {
    try {
      await repositoryConfig.shutdown();
    } catch (cleanupError) {
      if (repositoryConfig.kind !== "postgres") throw cleanupError;
      recordRuntimeOperationalEvent({ recentOperationalEvents }, "error", "storage_startup_cleanup_failed", {
        storageKind: repositoryConfig.kind,
        error: runtimeErrorDetails(cleanupError, true)
      });
      throw new AggregateError(
        [error, cleanupError],
        "API bootstrap and PostgreSQL cleanup failed.",
        { cause: error }
      );
    }
    throw error;
  }

  let presenceSweep: Promise<void> | null = null;
  const presenceSweepHandle = setInterval(() => {
    if (presenceSweep) return;
    presenceSweep = services.participantRuntime.expireConnections()
      .catch(() => { process.stderr.write("participant_presence_sweep_failed\n"); })
      .finally(() => { presenceSweep = null; });
  }, 1_000);
  presenceSweepHandle.unref();

  return {
    config: {
      port: configuredPort,
      shutdownDrainDelayMs,
      maxJsonBodyBytes,
      maxSourcePackageJsonBodyBytes,
      maxParticipantProgressJsonBodyBytes,
      httpTimeouts: {
        headersTimeoutMs: httpHeadersTimeoutMs,
        requestTimeoutMs: httpRequestTimeoutMs,
        keepAliveTimeoutMs: httpKeepAliveTimeoutMs
      },
      transportSecurity: {
        hstsEnabled
      },
      publicNativeApiBaseUrl,
      systemCheckMedia,
      originalUiVersion,
      operatorAuthRequired,
      bootstrapAdmin: {
        configured: Boolean(bootstrapAdmin)
      },
      adminLoginProtection: {
        maxFailures: adminLoginMaxFailures,
        failureWindowMs: adminLoginFailureWindowMs
      },
      adminPasswordPolicy: configuredAdminPasswordPolicy,
      proofOfWork: proofOfWork.publicConfig,
      participantLoginProtection: {
        requirePassword: requireLoginPassword,
        maxFailures: participantLoginMaxFailures,
        failureWindowMs: participantLoginFailureWindowMs
      },
      participantAccessTimeZone,
      xmlSchema: {
        profile: xmlSchemaProfile,
        validatedByXsd: xmlSchemaProfile === "original-19",
        supportedVersions: originalXmlSchemaVersions,
        supportedMajorRanges: originalXmlSchemaPolicy
      },
      environment: {
        firstSliceStore: store,
        firstSliceFilePresent: Boolean(process.env.FIRST_SLICE_FILE),
        firstSliceSqliteFilePresent: Boolean(process.env.FIRST_SLICE_SQLITE_FILE),
        firstSlicePostgresUrlPresent: Boolean(process.env.FIRST_SLICE_POSTGRES_URL),
        firstSliceMaxJsonBodyBytesPresent: Boolean(
          process.env.FIRST_SLICE_MAX_JSON_BODY_BYTES
        ),
        firstSliceMaxSourcePackageJsonBodyBytesPresent: Boolean(
          process.env.FIRST_SLICE_MAX_SOURCE_PACKAGE_JSON_BODY_BYTES
        ),
        firstSliceMaxParticipantProgressJsonBodyBytesPresent: Boolean(
          process.env.FIRST_SLICE_MAX_PARTICIPANT_PROGRESS_JSON_BODY_BYTES
        ),
        firstSliceOperatorAuthRequired: operatorAuthRequired,
        firstSliceHstsEnabled: hstsEnabled,
        firstSliceBootstrapAdminUsernamePresent: Boolean(
          process.env.FIRST_SLICE_BOOTSTRAP_ADMIN_USERNAME
        ),
        firstSliceBootstrapAdminDisplayNamePresent: Boolean(
          process.env.FIRST_SLICE_BOOTSTRAP_ADMIN_DISPLAY_NAME
        ),
        firstSliceBootstrapAdminPasswordFilePresent: Boolean(
          process.env.FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE
        ),
        firstSliceAdminLoginMaxFailuresPresent: Boolean(
          process.env.FIRST_SLICE_ADMIN_LOGIN_MAX_FAILURES
        ),
        firstSliceAdminLoginFailureWindowMsPresent: Boolean(
          process.env.FIRST_SLICE_ADMIN_LOGIN_FAILURE_WINDOW_MS
        ),
        firstSliceAdminPasswordMinLengthPresent: Boolean(
          process.env.FIRST_SLICE_ADMIN_PASSWORD_MIN_LENGTH
        ),
        firstSliceAdminPasswordPatternPresent: Boolean(
          process.env.FIRST_SLICE_ADMIN_PASSWORD_PATTERN
        ),
        firstSliceProofOfWorkScopesPresent: Boolean(
          process.env.FIRST_SLICE_PROOF_OF_WORK_SCOPES
        ),
        firstSliceProofOfWorkSecretPresent: Boolean(
          process.env.FIRST_SLICE_PROOF_OF_WORK_SECRET
        ),
        firstSliceProofOfWorkPreviousSecretPresent: Boolean(
          process.env.FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET
        ),
        firstSliceProofOfWorkMaxNumberPresent: Boolean(
          process.env.FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER
        ),
        firstSliceProofOfWorkTtlMsPresent: Boolean(
          process.env.FIRST_SLICE_PROOF_OF_WORK_TTL_MS
        ),
        firstSliceParticipantLoginMaxFailuresPresent: Boolean(
          process.env.FIRST_SLICE_PARTICIPANT_LOGIN_MAX_FAILURES
        ),
        firstSliceParticipantLoginFailureWindowMsPresent: Boolean(
          process.env.FIRST_SLICE_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS
        ),
        firstSliceBootstrapDemo: demoBootstrapEnabled,
        httpHeadersTimeoutMsPresent: Boolean(process.env.HTTP_HEADERS_TIMEOUT_MS),
        httpRequestTimeoutMsPresent: Boolean(process.env.HTTP_REQUEST_TIMEOUT_MS),
        httpKeepAliveTimeoutMsPresent: Boolean(
          process.env.HTTP_KEEP_ALIVE_TIMEOUT_MS
        ),
        appBuildShaPresent: Boolean(process.env.APP_BUILD_SHA),
        appBuildTimestampPresent: Boolean(process.env.APP_BUILD_TIMESTAMP),
        bugReportGithubRepositoryPresent: Boolean(bugReportGithubRepository),
        bugReportGithubTokenPresent: Boolean(bugReportGithubToken)
      }
    },
    bugReport: {
      enabled: Boolean(bugReportGithubRepository && bugReportGithubToken),
      repository: bugReportGithubRepository,
      token: bugReportGithubToken,
      submissionWindows: new Map<string, BugReportSubmissionWindow>()
    },
    repositoryConfig,
    repository,
    requestLifecycle,
    proofOfWork,
    originalSessionProof,
    services,
    metrics: createRuntimeMetrics(),
    recentOperationalEvents,
    lifecycle: {
      phase: "running" as "running" | "draining",
      shutdownRequestedAt: null as string | null
    },
    build: {
      commitSha: process.env.APP_BUILD_SHA ?? null,
      builtAt: process.env.APP_BUILD_TIMESTAMP ?? null
    },
    shutdown: async () => {
      clearInterval(presenceSweepHandle);
      await presenceSweep;
      await requestLifecycle.drain();
      await repositoryConfig.shutdown();
    }
  };
};

export type ApiRuntime = Awaited<ReturnType<typeof createApiRuntime>>;
