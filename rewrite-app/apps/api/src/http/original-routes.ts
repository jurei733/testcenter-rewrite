import { type ProductionApiServerOptions, type ApiRuntime } from "../api-runtime.js";
import { createAttachmentPagesPdf } from "../attachment-pages-pdf.js";
import type { NativeBroadcaster } from "../native-broadcaster.js";
import { handleOriginalAdminHttp, originalAdminRouteLabel } from "../original-admin-http.js";
import { handleOriginalAssetHttp, originalAssetRouteLabel } from "../original-asset-http.js";
import { handleOriginalAttachmentHttp } from "../original-attachment-http.js";
import {
  MAX_PARTICIPANT_RESOURCE_BYTE_RANGES,
  originalFileRangeReply,
  selectOriginalFileRanges
} from "../original-file-byte-ranges.js";
import { handleOriginalMonitorHttp } from "../original-monitor-http.js";
import { handleOriginalReviewHttp, originalReviewRouteLabel } from "../original-review-http.js";
import { handleOriginalSessionHttp } from "../original-session-http.js";
import { handleOriginalSystemCheckHttp, originalSystemCheckRouteLabel } from "../original-system-check-http.js";
import { handleOriginalTestHttp } from "../original-test-http.js";
import { handleOriginalWorkspaceHttp } from "../original-workspace-http.js";
import { logStructured } from "../runtime-metrics.js";
import { sendOriginalJson } from "./original-json.js";
import {
  MAX_APPLICATION_SETTINGS_JSON_BODY_BYTES,
  RequestBodyTooLargeError,
  ClientRequestAbortedError,
  InvalidMultipartBodyError,
  readRequestBuffer,
  readMultipartAttachmentUpload,
  readJsonBody
} from "./request-body.js";
import { type HttpRequest } from "./request.js";
import { participantResourceSecurityHeaders, systemCheckMediaResourcePolicy } from "./resource-response.js";
import {
  buildAttachmentContentDisposition,
  endResponse,
  securityHeaders,
  sendAsset,
  sendJson
} from "./responses.js";

// Preserve the IQB handler order, including encoded resource paths and HEAD.
export async function handleOriginalRoutes(
  { request, response, url, pathname }: HttpRequest,
  runtime: ApiRuntime, requestId: string, method: string,
  options: ProductionApiServerOptions, broadcaster?: NativeBroadcaster
): Promise<boolean> {
  const { services, metrics, config: { systemCheckMedia } } = runtime;
  if(await handleOriginalAssetHttp({request,pathname,services,
    emptyAssignmentsAsObject: runtime.config.originalUiVersion === '19.2',
    readBody:()=>readJsonBody<unknown>(request,runtime.config.maxJsonBodyBytes,true),readBuffer:limit=>readRequestBuffer(request,limit),
    propagateError:error=>error instanceof ClientRequestAbortedError||error instanceof RequestBodyTooLargeError,
    reportError:receipt=>{if(receipt.errorCode==='internal_error')metrics.errorCounts.internal+=1;else metrics.errorCounts.firstSlice+=1;
      logStructured(receipt.statusCode>=500?'error':'info','native_asset_error',{requestId,route:originalAssetRouteLabel(request.method??'',pathname),...receipt});},
    header:(name,value)=>response.setHeader(name,value),
    raw:(status,text,contentType)=>{response.writeHead(status,{...securityHeaders,'content-type':contentType});endResponse(response,text);},
    binary:(status,bytes,headers)=>{response.writeHead(status,{...securityHeaders,...headers});endResponse(response,bytes);}}))return true;
  if(await handleOriginalAdminHttp({request,pathname,services,clean:()=>broadcaster?.clean(),reportError:receipt=>{
    if(receipt.errorCode==='internal_error')metrics.errorCounts.internal+=1;else metrics.errorCounts.firstSlice+=1;
    logStructured(receipt.statusCode>=500?'error':'info','native_administration_error',{requestId,route:originalAdminRouteLabel(request.method??'',pathname),...receipt});
  },readBody:decode=>readJsonBody<unknown>(request,runtime.config.maxJsonBodyBytes,true,decode),
    readSettingsBody: () => readJsonBody<unknown>(request, MAX_APPLICATION_SETTINGS_JSON_BODY_BYTES, true),
    propagateError:error=>error instanceof ClientRequestAbortedError||error instanceof RequestBodyTooLargeError,
    header:(name,value)=>response.setHeader(name,value),raw:(status,text,contentType)=>{response.writeHead(status,{...securityHeaders,'content-type':contentType});endResponse(response,text);}}))return true;
  if(await handleOriginalSystemCheckHttp({request,pathname,services,media:runtime.config.systemCheckMedia,readBody:()=>readJsonBody<unknown>(request,runtime.config.maxJsonBodyBytes,false),
    propagateError:error=>error instanceof ClientRequestAbortedError||error instanceof RequestBodyTooLargeError,
    reportError:receipt=>{if(receipt.errorCode==='internal_error')metrics.errorCounts.internal+=1;else metrics.errorCounts.firstSlice+=1;
      logStructured(receipt.statusCode>=500?'error':'info','native_system_check_error',{requestId,route:originalSystemCheckRouteLabel(request.method??'',pathname),...receipt});},
    header:(name,value)=>response.setHeader(name,value),raw:(status,text,contentType)=>{response.writeHead(status,{...securityHeaders,'content-type':contentType});endResponse(response,text);}}))return true;
  if(await handleOriginalWorkspaceHttp({request,pathname,searchParams:url.searchParams,services,readBody:decode=>readJsonBody<unknown>(request,runtime.config.maxJsonBodyBytes,false,decode),
    readUpload:()=>readRequestBuffer(request,runtime.config.maxSourcePackageJsonBodyBytes),
    propagateError:error=>error instanceof ClientRequestAbortedError||error instanceof RequestBodyTooLargeError,
    header:(name,value)=>response.setHeader(name,value),raw:(status,text,contentType)=>{response.writeHead(status,{...securityHeaders,'content-type':contentType});endResponse(response,text);},
    download:(body,fileName,mediaType)=>sendAsset(response,200,mediaType,body,{
      'content-disposition':buildAttachmentContentDisposition(fileName,true),'cache-control':'private, no-store',
      'content-length':String(body.byteLength)
    })}))return true;
  if(await handleOriginalAttachmentHttp({request, head: method === "HEAD", pathname, searchParams: url.searchParams, services,
    readUpload: () => {
      const contentType = request.headers['content-type'] ?? '';
      if (!/^multipart\/form-data(?:;|$)/i.test(contentType)) {
        throw new InvalidMultipartBodyError('An attachment upload requires multipart form data.');
      }
      return readMultipartAttachmentUpload(request, contentType, runtime.config.maxSourcePackageJsonBodyBytes);
    },
    pdf: async (attachments, labelTemplate, fileName) => {
      const body = await createAttachmentPagesPdf({attachments, labelTemplate, layout: 'original'});
      sendAsset(response, 200, 'application/pdf', body, {
        'content-disposition': `attachment; filename=${fileName}`,
        'cache-control': 'private, no-store',
        'content-length': String(body.byteLength)
      });
    },
    header: (name, value) => response.setHeader(name, value),
    json: (status, text) => {response.writeHead(status, {...securityHeaders, 'content-type': 'application/json'}); endResponse(response, text);},
    binary: (mediaType, body, inline, fileName) => sendAsset(response, 200, mediaType, body, {
      'content-disposition': buildAttachmentContentDisposition(fileName).replace(/^attachment;/, inline ? 'inline;' : 'attachment;'),
      'cache-control': 'private, no-store'
    })
  }))return true;
  // Both IQB releases use the server's monitor format. Only an unpinned
  // Rewrite deployment negotiates that format with the native client.
  const modernMonitor = runtime.config.originalUiVersion === undefined
    ? request.headers['x-testcenter-client-version'] === '19.2+'
    : runtime.config.originalUiVersion === '19.2';
  const subscribe = broadcaster ? async (target: Parameters<NativeBroadcaster['issue']>[0], credential: string) => {
    const ticket = await broadcaster.issue(target, credential, modernMonitor);
    if (ticket && !response.destroyed && !response.headersSent) response.setHeader('SubscribeToken', ticket);
  } : undefined;
  if (await handleOriginalMonitorHttp({request,requestId,pathname,searchParams:url.searchParams,services,subscribe,modernMonitor,readBody:(allowEmpty=false,decode)=>readJsonBody<unknown>(request,runtime.config.maxJsonBodyBytes,allowEmpty,decode),header:(name,value)=>response.setHeader(name,value),
    timeZone: runtime.config.participantAccessTimeZone,
    raw:(status,text,contentType)=>{response.writeHead(status,{'content-type':contentType});response.end(text);}})) return true;
  if(await handleOriginalReviewHttp({request,pathname,services,
    propagateError:error=>error instanceof ClientRequestAbortedError||error instanceof RequestBodyTooLargeError,
    reportError:receipt=>{
      if(receipt.errorCode==='internal_error')metrics.errorCounts.internal+=1;else metrics.errorCounts.firstSlice+=1;
      logStructured(receipt.statusCode>=500?'error':'info','native_review_error',{requestId,...receipt,method:request.method,path:originalReviewRouteLabel('',pathname)?.trim()??'/test/:testId/review'});
    },
    readBody:(allowEmpty=false,decode)=>readJsonBody<unknown>(request,runtime.config.maxJsonBodyBytes,allowEmpty,decode),
    header:(name,value)=>response.setHeader(name,value),
    raw:(status,text,contentType)=>{
      response.writeHead(status,contentType ? {...securityHeaders,'content-type':contentType} : securityHeaders);
      endResponse(response,text);
    }}))return true;
  if (await handleOriginalTestHttp({request, pathname, services,subscribe,
    timeZone: runtime.config.participantAccessTimeZone,
    reason: text => {response.statusMessage=text;},
    readBody: (allowEmpty = false, decode, purpose) => readJsonBody<unknown>(request, purpose === 'unit-progress' ? runtime.config.maxParticipantProgressJsonBodyBytes : runtime.config.maxJsonBodyBytes, allowEmpty, decode), header: (name, value) => response.setHeader(name, value),
    send: (status, value) => sendJson(response, status, value),
    raw: (status, text, contentType) => {response.writeHead(status, {...securityHeaders, "content-type": contentType}); endResponse(response,text);},
    // Only successfully capability-authorized native Resource bytes reach this
    // callback. Opaque Verona players fetch and frame them without cookies.
    binary: (bytes, contentType) => {
      if (systemCheckMedia) {
        response.setHeader("content-security-policy", systemCheckMediaResourcePolicy);
        response.setHeader("cache-control", "private, no-store");
      }
      // Protected Resource responses do not publish representation
      // validators. A conditional Range therefore returns the full file.
      const selection = request.headers.range !== undefined && request.headers["if-range"] === undefined
        ? selectOriginalFileRanges(request.headers.range, bytes.byteLength, MAX_PARTICIPANT_RESOURCE_BYTE_RANGES)
        : "ignore";
      const reply = originalFileRangeReply(selection, bytes.byteLength, contentType, method === "HEAD",
        () => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
      response.writeHead(reply.status, {
        ...participantResourceSecurityHeaders,
        "access-control-allow-origin": "*",
        "access-control-expose-headers": "accept-ranges, content-range",
        ...reply.headers
      });
      endResponse(response, reply.bytes);
    }
  })) return true;

  if (await handleOriginalSessionHttp({request, pathname, services, proof: runtime.originalSessionProof,
    includeAdminLoginMode: runtime.config.originalUiVersion === '19.2',
    timeZone: runtime.config.participantAccessTimeZone, createErrorId: options.originalSessionErrorId,
    propagateError: error => error instanceof ClientRequestAbortedError || error instanceof RequestBodyTooLargeError,
    reportError: receipt => {
      if (receipt.errorCode === 'internal_error') metrics.errorCounts.internal += 1;
      else metrics.errorCounts.firstSlice += 1;
      // Correlation belongs in private process logs, never the public diagnostics DTO.
      logStructured(receipt.statusCode >= 500 ? 'error' : 'info', 'native_session_error',
        {requestId, method, path: pathname, ...receipt});
    },
    readBody: () => readJsonBody<unknown>(request, runtime.config.maxJsonBodyBytes), header: (name, value) => response.setHeader(name, value),
    raw: (status, text, contentType) => {response.writeHead(status, {...securityHeaders, "content-type": contentType}); endResponse(response,text);},
    send: (status, value) => {
      if (status === 205) {
        response.writeHead(205, {...securityHeaders, "content-type": "text/html; charset=UTF-8", "content-length": "0"});
        response.end();
      }
      else sendOriginalJson(response, value, status);
    }})) return true;
  return false;
}
