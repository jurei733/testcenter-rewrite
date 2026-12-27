import { Injectable } from "@angular/core";

import { productionApiRoutes } from "@testcenter-rewrite-app/contracts/api-routes";
import type { ApiErrorResponse } from "@testcenter-rewrite-app/contracts";

export type ApiErrorLike = ApiErrorResponse & {
  statusCode?: number;
  response?: { url?: string; errorId: string | null; testMode: string | null; statusText: string };
};

export type ApiDownload = {
  statusCode: number;
  blob: Blob;
  filename: string | null;
};

@Injectable({ providedIn: "root" })
export class RewriteAppApiService {
  async send<T>(
    method: string,
    path: string,
    body?: unknown,
    extraHeaders: Record<string, string> = {},
    signal?: AbortSignal
  ): Promise<{ statusCode: number; payload: T }> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...extraHeaders
    };
    const init: RequestInit = {
      method,
      headers,
      signal
    };

    if (body !== undefined && method !== "GET" && method !== "HEAD") {
      if (body instanceof FormData) {
        init.body = body;
      } else {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(body);
      }
    }

    const response = await fetch(path, init);
    const contentType = response.headers.get("content-type") ?? "";
    let payload: unknown = null;

    if (response.status !== 204) {
      payload = contentType.includes("application/json")
        ? await response.json()
        : await response.text();
    }

    if (!response.ok) {
      const error = this.responseError(path, response, payload);
      if (path === productionApiRoutes.admin.currentSession && error.error === "admin_session_invalid") {
        error.response = {
          errorId: response.headers.get("x-request-id"),
          testMode: null,
          statusText: response.statusText
        };
      }
      throw error;
    }

    return {
      statusCode: response.status,
      payload: payload as T
    };
  }

  async download(
    path: string,
    extraHeaders: Record<string, string> = {},
    signal?: AbortSignal,
    body?: unknown
  ): Promise<ApiDownload> {
    const response = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
      headers: {
        Accept: "*/*",
        ...extraHeaders,
        ...(body === undefined ? {} : { "Content-Type": "application/json" })
      }
    });
    if (!response.ok) {
      const contentType = response.headers.get("content-type") ?? "";
      const payload = contentType.includes("application/json")
        ? await response.json()
        : await response.text();
      throw this.responseError(path, response, payload);
    }

    return {
      statusCode: response.status,
      blob: await response.blob(),
      filename: this.readDownloadFilename(
        response.headers.get("content-disposition")
      )
    };
  }

  uploadMultipart<T>(
    path: string,
    body: FormData,
    extraHeaders: Record<string, string>,
    {signal, onProgress}: {signal: AbortSignal; onProgress: (percent: number) => void}
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const canceled = () => new Error("Hochladen abgebrochen.");
      if (signal.aborted) {
        reject(canceled());
        return;
      }
      const request = new XMLHttpRequest();
      request.open("POST", path);
      request.setRequestHeader("Accept", "application/json");
      for (const [name, value] of Object.entries(extraHeaders)) {
        request.setRequestHeader(name, value);
      }
      request.upload.addEventListener("progress", event => {
        if (event.lengthComputable && event.total > 0) {
          onProgress(Math.floor(event.loaded * 100 / event.total));
        }
      });
      request.upload.addEventListener("load", () => onProgress(100), { once: true });
      request.addEventListener("load", () => {
        try {
          const contentType = request.getResponseHeader("Content-Type") ?? "";
          const payload: unknown = contentType.includes("application/json")
            ? JSON.parse(request.responseText)
            : request.responseText;
          if (request.status < 200 || request.status >= 300) {
            reject(this.normalizeApiError(request.status, payload));
          } else {
            resolve(payload as T);
          }
        } catch (error) {
          reject(error);
        }
      }, { once: true });
      request.addEventListener("error", () => reject(new Error("Hochladen fehlgeschlagen.")), { once: true });
      const abort = () => request.abort();
      request.addEventListener("abort", () => reject(canceled()), { once: true });
      request.addEventListener("loadend", () => signal.removeEventListener("abort", abort), { once: true });
      signal.addEventListener("abort", abort, { once: true });
      request.send(body);
    });
  }

  isApiError(value: unknown): value is ApiErrorLike {
    return value != null && typeof value === "object" && "error" in value;
  }

  private responseError(path: string, response: Response, payload: unknown): ApiErrorLike {
    const error = this.normalizeApiError(response.status, payload);
    if (path.startsWith("/workspace/") || path === productionApiRoutes.system.getApplicationSettings) {
      error.response = {
        url: response.url,
        errorId: response.headers.get("error-id"),
        testMode: response.headers.get("test-mode"),
        statusText: response.statusText
      };
    }
    return error;
  }

  private normalizeApiError(statusCode: number, payload: unknown): ApiErrorLike {
    if (payload && typeof payload === "object" && "error" in payload) {
      return {
        ...(payload as ApiErrorResponse),
        statusCode
      };
    }

    return {
      error: "unexpected_error",
      message: typeof payload === "string" ? payload : `HTTP ${statusCode}`,
      statusCode,
      details: payload
    };
  }

  private readDownloadFilename(contentDisposition: string | null): string | null {
    if (!contentDisposition) {
      return null;
    }
    const encodedMatch = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i);
    if (encodedMatch?.[1]) {
      try {
        return decodeURIComponent(encodedMatch[1]);
      } catch {
        // Fall through to the ASCII filename when the extended value is malformed.
      }
    }
    return contentDisposition.match(/filename="([^"]+)"/i)?.[1] ?? null;
  }
}
