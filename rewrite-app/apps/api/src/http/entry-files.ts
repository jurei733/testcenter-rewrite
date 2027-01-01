import { endResponse, securityHeaders, sendAsset, sendError } from "./responses.js";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { type ServerResponse } from "node:http";
import { extname, relative, resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";

const htmlHeaders = {
  "content-type": "text/html; charset=utf-8"
};
const sendHtml = (
  response: ServerResponse,
  statusCode: number,
  html: string,
  permissionsPolicy?: string
): void => {
  response.writeHead(statusCode, {
    ...securityHeaders,
    ...htmlHeaders,
    "cache-control": "no-cache",
    ...(permissionsPolicy ? {
      "permissions-policy": permissionsPolicy,
      "cache-control": "private, no-store",
      // Cache.put also rejects Vary: *, including in an already installed shell worker.
      vary: "*"
    } : {})
  });
  endResponse(response, html);
};
export const sendRedirect = (
  response: ServerResponse,
  statusCode: 301 | 302 | 307 | 308,
  location: string
): void => {
  response.writeHead(statusCode, {
    ...securityHeaders,
    location,
    "cache-control": "no-cache"
  });
  endResponse(response);
};
const frontendBuildDirectoryCandidates = [
  resolve(process.cwd(), "dist/apps/web/browser"),
  fileURLToPath(
    new URL("../../../../../../../dist/apps/web/browser", import.meta.url)
  )
];

const resolveFrontendBuildDirectory = (): string => {
  const existingCandidate = frontendBuildDirectoryCandidates.find(candidate =>
    existsSync(candidate)
  );
  return existingCandidate ?? frontendBuildDirectoryCandidates[0];
};

const frontendBuildDirectory = resolveFrontendBuildDirectory();
const frontendIndexPath = resolve(frontendBuildDirectory, "index.html");

const resolveFrontendContentType = (pathname: string): string => {
  switch (extname(pathname)) {
    case ".css":
      return "text/css; charset=utf-8";
    case ".js":
      return "text/javascript; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".webmanifest":
      return "application/manifest+json; charset=utf-8";
    case ".map":
      return "application/json; charset=utf-8";
    case ".ico":
      return "image/x-icon";
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".woff2":
      return "font/woff2";
    default:
      return "application/octet-stream";
  }
};

export const serveFrontendRequest = async (
  response: ServerResponse,
  pathname: string,
  permissionsPolicy?: string,
  originalUiVersion?: string
): Promise<boolean> => {
  if (!(pathname === "/" || pathname === "/app" || pathname.startsWith("/app/"))) {
    return false;
  }

  if (!existsSync(frontendBuildDirectory) || !existsSync(frontendIndexPath)) {
    sendError(
      response,
      503,
      "frontend_not_built",
      "Angular frontend assets are not available. Run the frontend build first.",
      {
        expectedDirectory: frontendBuildDirectory
      }
    );
    return true;
  }

  const relativePath =
    pathname === "/" || pathname === "/app"
      ? ""
      : pathname.replace(/^\/app\/?/, "");

  // Native route IDs are path data and can contain dots.
  // Recognize the exact client routes before applying the asset extension rule.
  const nativeMonitorRoute = /^group-monitor(?:\/[^/]+){0,2}\/?$/.test(relativePath);
  const nativeAttachmentRoute = /^attachment-manager\/[^/]+(?:\/(?:attachment-overview|capture-image))?\/?$/.test(relativePath);
  const nativeSystemCheckRoute = /^check\/[^/]+\/[^/]+(?:\/[wnuqr])?\/?$/.test(relativePath);
  const nativeWorkspaceRoute = /^admin\/[^/]+(?:\/[^/]+)*\/?$/.test(relativePath);
  if (relativePath === "" || nativeMonitorRoute || nativeAttachmentRoute || nativeSystemCheckRoute || nativeWorkspaceRoute || !relativePath.includes(".")) {
    const html = await readFile(frontendIndexPath, "utf8");
    const media = permissionsPolicy ? '<meta name="testcenter-system-check-media">' : "";
    const release = originalUiVersion === "19.0" || originalUiVersion === "19.2"
      ? `<meta name="testcenter-original-ui-version" content="${originalUiVersion}">` : "";
    const document = media || release ? html.replace("</head>", media + release + "</head>") : html;
    sendHtml(response, 200, document, permissionsPolicy);
    return true;
  }

  const candidatePath = resolve(frontendBuildDirectory, relativePath);
  const candidateRelativePath = relative(frontendBuildDirectory, candidatePath);
  if (candidateRelativePath.startsWith("..")) {
    sendError(response, 404, "not_found", "Frontend asset not found.");
    return true;
  }

  try {
    const assetStat = await stat(candidatePath);
    if (!assetStat.isFile()) {
      throw new Error("Not a file");
    }
    const body = await readFile(candidatePath);
    const isServiceWorker = relativePath === "service-worker.js";
    const isHashedAsset = /(?:^|\/)(?:chunk|main|styles)-[a-z0-9]+\.(?:css|js)$/i.test(
      relativePath
    );
    sendAsset(response, 200, resolveFrontendContentType(candidatePath), body, {
      "cache-control": isServiceWorker
        ? "no-cache, no-store, must-revalidate"
        : isHashedAsset
          ? "public, max-age=31536000, immutable"
          : "no-cache",
      ...(isServiceWorker ? { "service-worker-allowed": "/app/" } : {})
    });
  } catch {
    sendError(response, 404, "not_found", "Frontend asset not found.", {
      assetPath: relativePath
    });
  }

  return true;
};
