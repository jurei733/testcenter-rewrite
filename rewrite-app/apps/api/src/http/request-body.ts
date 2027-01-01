import { isUtf8 } from "node:buffer";
import { type IncomingMessage } from "node:http";

export const MAX_APPLICATION_SETTINGS_JSON_BODY_BYTES = 28_100_000;
export class RequestBodyTooLargeError extends Error {
  constructor(readonly maxJsonBodyBytes: number) {
    super(`Request body exceeds the configured ${maxJsonBodyBytes} byte limit.`);
    this.name = "RequestBodyTooLargeError";
  }
}

export class ClientRequestAbortedError extends Error {
  constructor(cause: unknown) {
    super("The client closed an HTTP upload before body consumption finished.", { cause });
    this.name = "ClientRequestAbortedError";
  }
}

// Classify only a reset from the incoming body stream. A downstream database
// reset remains an internal failure, even if the client also disconnected.
export const readRequestChunks = async function* (request: IncomingMessage) {
  try {
    yield* request;
  } catch (error) {
    // complete describes HTTP parsing, not whether the application consumed
    // the buffered body. A client can disconnect during asynchronous auth
    // after all bytes arrived but before the body reader emits end.
    if (request.aborted && !request.readableEnded && typeof error === "object" && error !== null &&
        "code" in error && error.code === "ECONNRESET") {
      throw new ClientRequestAbortedError(error);
    }
    throw error;
  }
};

export class InvalidMultipartBodyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidMultipartBodyError";
  }
}

type AttachmentUploadBody = {
  fileName: string;
  mediaType: string;
  dataBase64: string;
};

export const readRequestBuffer = async (
  request: IncomingMessage,
  maxBytes: number
): Promise<Buffer> => {
  const contentLengthHeader = request.headers["content-length"];
  const contentLength =
    typeof contentLengthHeader === "string" && /^\d+$/.test(contentLengthHeader)
      ? Number.parseInt(contentLengthHeader, 10)
      : null;
  if (contentLength !== null && contentLength > maxBytes) {
    throw new RequestBodyTooLargeError(maxBytes);
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of readRequestChunks(request)) {
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    totalBytes += buffer.byteLength;
    if (totalBytes > maxBytes) {
      throw new RequestBodyTooLargeError(maxBytes);
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
};

const parseMultipartBoundary = (contentType: string): string => {
  const match = /(?:^|;)\s*boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  const boundary = match?.[1] ?? match?.[2] ?? "";
  if (!boundary || boundary.length > 200 || /[\r\n]/.test(boundary)) {
    throw new InvalidMultipartBodyError(
      "Multipart attachment upload requires a valid boundary."
    );
  }
  return boundary;
};

const parseContentDispositionParameter = (
  disposition: string,
  parameter: string
): string | null => {
  const quoted = new RegExp(`${parameter}="([^"]*)"`, "i").exec(disposition);
  if (quoted) return quoted[1] ?? "";
  const bare = new RegExp(`${parameter}=([^;\\s]+)`, "i").exec(disposition);
  return bare?.[1] ?? null;
};

export const readMultipartAttachmentUpload = async (
  request: IncomingMessage,
  contentType: string,
  maxBytes: number
): Promise<AttachmentUploadBody> => {
  const boundary = parseMultipartBoundary(contentType);
  const body = await readRequestBuffer(request, maxBytes);
  const boundaryMarker = Buffer.from(`--${boundary}`, "utf8");
  const nextBoundaryMarker = Buffer.from(`\r\n--${boundary}`, "utf8");
  let cursor = body.indexOf(boundaryMarker);
  let upload: AttachmentUploadBody | null = null;

  while (cursor >= 0) {
    cursor += boundaryMarker.byteLength;
    if (body.subarray(cursor, cursor + 2).equals(Buffer.from("--"))) break;
    if (!body.subarray(cursor, cursor + 2).equals(Buffer.from("\r\n"))) {
      throw new InvalidMultipartBodyError("Malformed multipart boundary.");
    }
    cursor += 2;
    const headerEnd = body.indexOf(Buffer.from("\r\n\r\n"), cursor);
    if (headerEnd < 0) {
      throw new InvalidMultipartBodyError("Malformed multipart part headers.");
    }
    const headers = body.subarray(cursor, headerEnd).toString("latin1");
    const contentDisposition = /^content-disposition:\s*(.+)$/im.exec(headers)?.[1];
    if (!contentDisposition) {
      throw new InvalidMultipartBodyError(
        "Multipart attachment part is missing Content-Disposition."
      );
    }
    const fieldName = parseContentDispositionParameter(
      contentDisposition,
      "name"
    );
    const fileName = parseContentDispositionParameter(
      contentDisposition,
      "filename"
    );
    const dataStart = headerEnd + 4;
    const nextBoundary = body.indexOf(nextBoundaryMarker, dataStart);
    if (nextBoundary < 0) {
      throw new InvalidMultipartBodyError("Multipart body is not terminated.");
    }

    if (fieldName === "attachment" && fileName !== null) {
      if (upload) {
        throw new InvalidMultipartBodyError(
          "Upload exactly one attachment file per request."
        );
      }
      const mediaType = /^content-type:\s*([^;\r\n]+)/im.exec(headers)?.[1];
      // FormData sends UTF-8 filename bytes. Preserve legacy names with invalid UTF-8.
      const fileNameBytes = Buffer.from(fileName, "latin1");
      upload = {
        fileName: isUtf8(fileNameBytes) ? fileNameBytes.toString("utf8") : fileName,
        mediaType: mediaType?.trim() ?? "application/octet-stream",
        dataBase64: body.subarray(dataStart, nextBoundary).toString("base64")
      };
    }
    cursor = nextBoundary + 2;
  }

  if (!upload) {
    throw new InvalidMultipartBodyError(
      "Multipart attachment upload requires an 'attachment' file field."
    );
  }
  return upload;
};

export const readJsonBody = async <T>(
  request: IncomingMessage,
  maxJsonBodyBytes: number,
  allowEmpty = false,
  decode?: (payload: Uint8Array) => unknown
): Promise<T> => {
  const bytes = await readRequestBuffer(request, maxJsonBodyBytes);
  if (allowEmpty && !bytes.length) return undefined as T;
  return (decode ? decode(bytes) : JSON.parse(bytes.toString("utf8"))) as T;
};

// A tab can close after a position or player state arrived while the server is still
// checking the person. Consume only bounded native packets in parallel. No
// parsing, error response or write may precede the normal access checks.
export function nativeTestBodyReader(
  request: IncomingMessage, pathname: string, limits: { maxJsonBodyBytes: number; maxParticipantProgressJsonBodyBytes: number }
) {
  if (request.method === "PATCH" && request.headers.authtoken && request.headers["x-native-delivery-id"]) {
    const size = Number(request.headers["content-length"]);
    const unitState = /^\/test\/\d+\/unit\/[^/]+\/state$/.test(pathname);
    const testState = request.headers["x-native-state-base"] && /^\/test\/\d+\/state$/.test(pathname);
    const limit = unitState ? limits.maxParticipantProgressJsonBodyBytes : limits.maxJsonBodyBytes;
    if ((unitState || testState) && size > 0 && size <= Math.min(8192, limit)) {
      const packet = readRequestBuffer(request, size);
      void packet.catch(() => {}); // Access may be denied without reading the packet.
      return async () => JSON.parse((await packet).toString("utf8")) as unknown;
    }
  }
  return (allowEmpty = false, decode?: (payload: Uint8Array) => unknown, purpose?: "unit-progress") =>
    readJsonBody<unknown>(request, purpose === "unit-progress" ? limits.maxParticipantProgressJsonBodyBytes :
      limits.maxJsonBodyBytes, allowEmpty, decode);
}

export const readOptionalJsonBody = async <T>(
  request: IncomingMessage,
  maxJsonBodyBytes: number
): Promise<T | null> => {
  const contentLengthHeader = request.headers["content-length"];
  const contentLength =
    typeof contentLengthHeader === "string" && /^\d+$/.test(contentLengthHeader)
      ? Number.parseInt(contentLengthHeader, 10)
      : null;
  if (contentLength !== null && contentLength > maxJsonBodyBytes) {
    throw new RequestBodyTooLargeError(maxJsonBodyBytes);
  }
  if (contentLength === 0) {
    return null;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of readRequestChunks(request)) {
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    totalBytes += buffer.byteLength;
    if (totalBytes > maxJsonBodyBytes) {
      throw new RequestBodyTooLargeError(maxJsonBodyBytes);
    }
    chunks.push(buffer);
  }

  const payload = Buffer.concat(chunks).toString("utf8").trim();
  return payload ? (JSON.parse(payload) as T) : null;
};
