import { createHash, X509Certificate } from "node:crypto";
import { promises as dns } from "node:dns";
import { createServer, request } from "node:https";
import { checkServerIdentity, createSecureContext, type PeerCertificate } from "node:tls";
import {
  createSystemCheckMediaHandler, isPinnedSystemCheckMediaBody, systemCheckMediaFrameHeaders,
  systemCheckMediaMaxResponseBytes, systemCheckMediaNotFoundHeaders, systemCheckMediaPlayerHeaders,
  systemCheckMediaPlayerPath, type SystemCheckMediaConfig
} from "./system-check-media.js";

function verifyMediaCertificate(config: SystemCheckMediaConfig, certificate: X509Certificate): void {
  if (certificate.subjectAltName !== `DNS:${config.mediaOrigin.hostname}`) {
    throw new Error("The Systemcheck media certificate must name only the configured media hostname.");
  }
  const spki = certificate.publicKey.export({ type: "spki", format: "der" });
  if (createHash("sha256").update(spki).digest("hex") !== config.mediaTlsSpkiSha256) {
    throw new Error("The Systemcheck media certificate does not match its configured TLS SPKI SHA-256.");
  }
}

export function createSystemCheckMediaServer(
  config: SystemCheckMediaConfig, artifact: Buffer, tls: { cert: Buffer; key: Buffer }
) {
  verifyMediaCertificate(config, new X509Certificate(tls.cert));
  const context = createSecureContext(tls);
  return createServer({
    // There is no default key, alternate vhost or cleartext upstream.
    SNICallback(host, done) {
      if (host === config.mediaOrigin.hostname) done(null, context);
      else done(new Error("Unrecognized Systemcheck media TLS hostname."));
    }
  }, createSystemCheckMediaHandler(config, artifact));
}

type MediaProbe = { path: string; method?: string; headers: Record<string, string>; player?: true };
const transportHeaders = new Set(["connection", "date", "keep-alive"]);

function checkMediaResponseHeaders(actual: Record<string, string[] | undefined>, expected: Record<string, string>): void {
  for (const [name, value] of Object.entries(expected)) {
    if (actual[name]?.length !== 1 || actual[name][0] !== value) throw new Error(`Unexpected ${name} header.`);
  }
  for (const name of Object.keys(actual)) {
    if (!Object.hasOwn(expected, name) && !transportHeaders.has(name)) throw new Error(`Unexpected ${name} header.`);
  }
}

async function probeMediaIngress(config: SystemCheckMediaConfig, address: string, probe: MediaProbe): Promise<void> {
  const origin = config.mediaOrigin;
  await new Promise<void>((resolve, reject) => {
    const outgoing = request({
      hostname: address,
      port: Number(origin.port || 443),
      servername: origin.hostname,
      path: probe.path,
      method: probe.method ?? "GET",
      headers: { host: origin.host, ...probe.headers },
      agent: false,
      signal: AbortSignal.timeout(15_000),
      rejectUnauthorized: true,
      checkServerIdentity(_host, certificate: PeerCertificate) {
        const error = checkServerIdentity(origin.hostname, certificate);
        if (error) return error;
        try {
          verifyMediaCertificate(config, new X509Certificate(certificate.raw));
        } catch (error) {
          return error as Error;
        }
      }
    }, async response => {
      try {
        if (response.statusCode !== (probe.player ? 200 : 404)) throw new Error(`Unexpected HTTP ${response.statusCode}.`);
        const length = Number(response.headers["content-length"]);
        if (!Number.isSafeInteger(length) || length < 0 || length > systemCheckMediaMaxResponseBytes) {
          throw new Error("Invalid response length.");
        }
        checkMediaResponseHeaders(response.headersDistinct, probe.player
          ? systemCheckMediaPlayerHeaders(config, length) : systemCheckMediaNotFoundHeaders);
        let received = 0;
        const chunks: Buffer[] = [];
        for await (const chunk of response) {
          received += chunk.byteLength;
          if (received > length) throw new Error("Response exceeds its declared length.");
          chunks.push(chunk);
        }
        if (received !== length || (probe.player && !isPinnedSystemCheckMediaBody(config, Buffer.concat(chunks)))) {
          throw new Error("Response bytes do not match the pinned Player and its guard.");
        }
        resolve();
      } catch (error) {
        response.destroy();
        reject(error);
      }
    });
    outgoing.on("error", reject);
    outgoing.end();
  });
}

export async function verifySystemCheckMediaIngress(config: SystemCheckMediaConfig): Promise<void> {
  const path = systemCheckMediaPlayerPath(config);
  const frame = systemCheckMediaFrameHeaders;
  const probes: MediaProbe[] = [
    { path, headers: frame, player: true },
    { path: "/", headers: frame },
    { path: "/app/", headers: frame },
    { path: "/healthz", headers: frame },
    { path: `${path}?check=ingress`, headers: frame },
    { path, headers: {} },
    { path, method: "POST", headers: frame },
    { path, headers: { ...frame, host: config.appOrigin.host } },
    { path, headers: { ...frame, cookie: "media_ingress_check=1" } },
    { path, headers: { ...frame, authorization: "Bearer media-ingress-check" } },
    { path, headers: { ...frame, authtoken: "media-ingress-check" } },
    { path, headers: { ...frame, "x-forwarded-host": config.mediaOrigin.host } }
  ];
  try {
    const addresses = await dns.lookup(config.mediaOrigin.hostname, { all: true });
    if (!addresses.length) throw new Error("The configured media hostname resolved to no addresses.");
    for (const { address } of addresses) {
      for (const probe of probes) await probeMediaIngress(config, address, probe);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Systemcheck media HTTPS ingress verification failed for ${config.mediaOrigin.origin}. ${reason}`, { cause: error });
  }
}
