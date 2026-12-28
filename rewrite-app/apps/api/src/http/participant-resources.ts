import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { randomUUID } from "node:crypto";
import type { SystemCheckMediaConfig } from "../system-check-media.js";
import { applyParticipantResourceCompatibility } from "../participant-resource-compatibility.js";
import { participantResourcePathByRequest } from "./participant-resource-path.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import {
  createMultipartByteRangeBody,
  participantResourceSecurityHeaders,
  resolveByteRanges,
  sendParticipantResourceAsset,
  systemCheckMediaResourcePolicy
} from "./resource-response.js";
import { endResponse, sendError } from "./responses.js";
import { participantResourcePattern } from "./route-patterns.js";

type ParticipantResourcesRequest = HttpRequest & {
  services: { participantRuntime: Pick<FirstSliceServices["participantRuntime"], "getResource"> };
  systemCheckMedia: SystemCheckMediaConfig | undefined;
};

export async function handleParticipantResourcesHttp(input: ParticipantResourcesRequest): Promise<boolean> {
  const { request, response, pathname, services, systemCheckMedia } = input;

  const participantResourceMatch = participantResourcePattern.exec(pathname);
  if (request.method === "OPTIONS" && participantResourceMatch?.groups) {
    response.writeHead(204, {
      ...participantResourceSecurityHeaders,
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, HEAD, OPTIONS",
      "access-control-allow-headers": "range",
      "access-control-max-age": "600",
      "content-length": "0"
    });
    endResponse(response);
    return true;
  }
  if (request.method === "GET" && participantResourceMatch?.groups) {
    const participantSessionId = decodeRouteGroup(
      participantResourceMatch.groups.participantSessionId
    );
    const resourcePath = participantResourcePathByRequest.get(request) ?? decodeRouteGroup(
      participantResourceMatch.groups.resourcePath
    );
    if (!participantSessionId || !resourcePath) {
      sendError(
        response,
        400,
        "participant_resource_path_invalid",
        "participantSessionId and resourcePath are required."
      );
      return true;
    }
    const resource = await services.participantRuntime.getResource({
      participantSessionId,
      resourcePath
    });
    if (systemCheckMedia) response.setHeader("content-security-policy", systemCheckMediaResourcePolicy);
    const resourceBody = applyParticipantResourceCompatibility(
      resource.mediaType,
      Buffer.from(resource.dataBase64, "base64")
    );
    const resourceHeaders = {
      "access-control-allow-origin": "*",
      "access-control-expose-headers":
        "accept-ranges, content-length, content-range",
      "accept-ranges": "bytes"
    };
    const rangeHeader = request.headers.range;
    if (rangeHeader !== undefined) {
      const byteRanges = resolveByteRanges(
        rangeHeader,
        resourceBody.byteLength
      );
      if (!byteRanges) {
        sendParticipantResourceAsset(
          response,
          416,
          resource.mediaType,
          Buffer.alloc(0),
          {
            ...resourceHeaders,
            "content-length": "0",
            "content-range": `bytes */${resourceBody.byteLength}`
          }
        );
        return true;
      }
      if (byteRanges.length > 1) {
        const boundary = `rewrite-range-${randomUUID().replaceAll("-", "")}`;
        const multipartBody = createMultipartByteRangeBody({
          boundary,
          contentType: resource.mediaType,
          resourceBody,
          byteRanges
        });
        sendParticipantResourceAsset(
          response,
          206,
          `multipart/byteranges; boundary=${boundary}`,
          multipartBody,
          {
            ...resourceHeaders,
            "content-length": String(multipartBody.byteLength)
          }
        );
        return true;
      }
      const byteRange = byteRanges[0]!;
      const partialBody = resourceBody.subarray(
        byteRange.start,
        byteRange.end + 1
      );
      sendParticipantResourceAsset(
        response,
        206,
        resource.mediaType,
        partialBody,
        {
          ...resourceHeaders,
          "content-length": String(partialBody.byteLength),
          "content-range":
            `bytes ${byteRange.start}-${byteRange.end}/${resourceBody.byteLength}`
        }
      );
      return true;
    }
    sendParticipantResourceAsset(
      response,
      200,
      resource.mediaType,
      resourceBody,
      {
        ...resourceHeaders,
        "content-length": String(resourceBody.byteLength)
      }
    );
    return true;
  }
  return false;
}
