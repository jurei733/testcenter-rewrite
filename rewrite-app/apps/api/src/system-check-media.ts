import { createHash } from "node:crypto";
import type { RequestListener } from "node:http";
import { parse as parseDomain } from "tldts";
import { parsePublicNativeApiBaseUrl } from "./public-native-api-base-url.js";

const sha256 = (value: string | Buffer): string => createHash("sha256").update(value).digest("hex");
const isDigest = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{64}$/u.test(value);

export type SystemCheckMediaConfig = {
  appOrigin: URL;
  mediaOrigin: URL;
  workspaceNumber: string;
  checkId: string;
  unitDocumentPath: string;
  playerSha256: string;
  definitionSha256: string;
  mediaTlsSpkiSha256: string;
};

const parseHttpsOrigin = (value: unknown): URL => {
  const canonical = typeof value === "string" ? parsePublicNativeApiBaseUrl(value) : undefined;
  const url = canonical ? new URL(canonical) : null;
  if (!url || url.protocol !== "https:" || url.origin !== value || url.hostname.endsWith(".") || url.port === "0") {
    throw new Error("Systemcheck media requires a canonical HTTPS origin.");
  }
  return url;
};

export function parseSystemCheckMedia(value: string | undefined): SystemCheckMediaConfig | undefined {
  if (!value) return undefined;
  try {
    const { appOrigin, mediaOrigin, workspaceNumber, checkId, playerSha256, definitionSha256, mediaTlsSpkiSha256 } = JSON.parse(value);
    const app = parseHttpsOrigin(appOrigin);
    const media = parseHttpsOrigin(mediaOrigin);
    // Comparing ICANN registrations also excludes sibling tenants on a shared private suffix.
    const appSite = parseDomain(app.hostname, { allowPrivateDomains: false });
    const mediaSite = parseDomain(media.hostname, { allowPrivateDomains: false });
    if (
      !appSite.isIcann || !mediaSite.isIcann || !appSite.domain || !mediaSite.domain ||
      appSite.domain === mediaSite.domain ||
      typeof workspaceNumber !== "string" || !/^[1-9][0-9]{0,18}$/u.test(workspaceNumber) ||
      BigInt(workspaceNumber) > 9223372036854775807n ||
      typeof checkId !== "string" || !checkId || /[\/\\\u0000-\u001f\u007f]/u.test(checkId) ||
      !isDigest(playerSha256) || !isDigest(definitionSha256) || !isDigest(mediaTlsSpkiSha256)
    ) {
      throw new Error("Invalid Systemcheck media settings.");
    }
    const unitDocumentPath = `/app/check/${workspaceNumber}/${encodeURIComponent(checkId)}/u`;
    if (new URL(unitDocumentPath, app).pathname !== unitDocumentPath) {
      throw new Error("The Systemcheck media Unit URL is not canonical.");
    }
    return { appOrigin: app, mediaOrigin: media, workspaceNumber, checkId, unitDocumentPath,
      playerSha256, definitionSha256, mediaTlsSpkiSha256 };
  } catch {
    throw new Error("FIRST_SLICE_SYSTEM_CHECK_MEDIA requires HTTPS hosts on distinct registrable ICANN domains, a workspace number, a check ID, both content digests and the media TLS SPKI SHA-256.");
  }
}

export const systemCheckMediaPlayerPath = (config: SystemCheckMediaConfig): string => `/${config.playerSha256}.html`;

export function systemCheckMediaPermissionsPolicy(
  config: SystemCheckMediaConfig | undefined, host: string | undefined, pathname: string
): string | undefined {
  if (
    !config || host !== config.appOrigin.host ||
    pathname !== config.unitDocumentPath
  ) return undefined;
  const origins = `self "${config.mediaOrigin.origin}"`;
  // The top document must also be allowed to use the feature to delegate it.
  return `camera=(${origins}), geolocation=(), microphone=(${origins})`;
}

type SystemCheckMediaScope = { workspaceNumber: string; checkName: string };

export function matchesSystemCheckMediaScope(
  config: SystemCheckMediaConfig | undefined, host: string | undefined, request: SystemCheckMediaScope
): config is SystemCheckMediaConfig {
  return Boolean(config && host === config.appOrigin.host &&
    request.workspaceNumber === config.workspaceNumber && request.checkName === config.checkId);
}

export function selectSystemCheckMedia(
  config: SystemCheckMediaConfig | undefined, host: string | undefined, request: SystemCheckMediaScope,
  unit: { wire: { player: string; def: string }; sourcePackageIds: readonly (string | null)[] }
): { appOrigin: string; url: string; identity: string } | undefined {
  if (!matchesSystemCheckMediaScope(config, host, request)) return undefined;
  const { player, def } = unit.wire;
  if (!player.trim() || !def.trim() ||
    sha256(player) !== config.playerSha256 || sha256(def) !== config.definitionSha256) return undefined;

  const appOrigin = config.appOrigin.origin;
  const url = config.mediaOrigin.origin + systemCheckMediaPlayerPath(config);
  const identity = sha256(JSON.stringify([
    appOrigin, url, config.workspaceNumber, config.checkId,
    config.definitionSha256, config.mediaTlsSpkiSha256, unit.sourcePackageIds
  ]));
  return { appOrigin, url, identity };
}

const playerPreambleLength = (body: Buffer): number => {
  const html = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body);
  const doctype = /^(?:\uFEFF)?<!doctype html[ \t\r\n\f]*>/iu.exec(html)?.[0];
  if (!doctype) throw new Error("The Systemcheck media Player must start with an HTML doctype.");
  return Buffer.byteLength(doctype);
};

const playerGuard = (config: SystemCheckMediaConfig): Buffer => {
  // Install before any Player code. Verona Players on this host can only receive
  // browser messages from the configured parent, including the pinned start data.
  const parent = JSON.stringify(config.appOrigin.origin);
  return Buffer.from(`<script>addEventListener("message", event => {
    if (event.source !== window.parent || event.origin !== ${parent}) event.stopImmediatePropagation();
  }, true);</script>`);
};

export function isPinnedSystemCheckMediaBody(config: SystemCheckMediaConfig, body: Buffer): boolean {
  const offset = playerPreambleLength(body);
  const guard = playerGuard(config);
  const end = offset + guard.byteLength;
  return body.subarray(offset, end).equals(guard) && createHash("sha256")
    .update(body.subarray(0, offset)).update(body.subarray(end)).digest("hex") === config.playerSha256;
}

export const systemCheckMediaMaxResponseBytes = 72 * 1024 * 1024;

const mediaBaseHeaders = {
  "cache-control": "no-store",
  "strict-transport-security": "max-age=31536000",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff"
};

export const systemCheckMediaNotFoundHeaders = {
  ...mediaBaseHeaders,
  "content-length": "0",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "x-frame-options": "DENY"
};

export function systemCheckMediaPlayerHeaders(config: SystemCheckMediaConfig, size: number): Record<string, string> {
  const csp = [
    "default-src 'none'",
    "frame-src 'none'",
    "worker-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    "img-src data: blob:",
    "media-src data: blob:",
    "font-src data:",
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors ${config.appOrigin.origin}`,
    "sandbox allow-scripts allow-same-origin"
  ].join("; ");

  return {
    ...mediaBaseHeaders,
    "content-type": "text/html; charset=utf-8",
    "content-length": String(size),
    "content-security-policy": csp,
    "permissions-policy": "camera=(self), microphone=(self), geolocation=()"
  };
}

export const systemCheckMediaFrameHeaders = {
  "sec-fetch-site": "cross-site",
  "sec-fetch-dest": "iframe",
  "sec-fetch-mode": "navigate"
};

export function createSystemCheckMediaHandler(config: SystemCheckMediaConfig, artifact: Buffer): RequestListener {
  if (sha256(artifact) !== config.playerSha256) {
    throw new Error("The Systemcheck media Player file does not match its configured SHA-256.");
  }
  const offset = playerPreambleLength(artifact);
  const body = Buffer.concat([artifact.subarray(0, offset), playerGuard(config), artifact.subarray(offset)]);
  if (body.byteLength > systemCheckMediaMaxResponseBytes) throw new Error("The Systemcheck media Player is too large.");
  const playerHeaders = systemCheckMediaPlayerHeaders(config, body.byteLength);
  const path = systemCheckMediaPlayerPath(config);
  return (request, response) => {
    // This TLS endpoint owns the full virtual host. HTTP forwarding and
    // credential-bearing requests never reach the artifact response.
    const headers = request.headers;
    if (
      (request.method !== "GET" && request.method !== "HEAD") ||
      request.headersDistinct.host?.length !== 1 || headers.host !== config.mediaOrigin.host || request.url !== path ||
      Object.entries(systemCheckMediaFrameHeaders).some(([name, value]) => headers[name] !== value) ||
      Object.keys(headers).some(name => forbiddenMediaRequestHeaders.has(name) || name.startsWith("x-forwarded-"))
    ) {
      response.writeHead(404, systemCheckMediaNotFoundHeaders);
      response.end();
      return;
    }
    response.writeHead(200, playerHeaders);
    response.end(request.method === "HEAD" ? undefined : body);
  };
}

const forbiddenMediaRequestHeaders = new Set([
  "cookie", "cookie2", "authorization", "proxy-authorization", "authtoken", "referer", "forwarded", "via"
]);
