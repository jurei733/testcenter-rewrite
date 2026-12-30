import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import type {
  DeleteApplicationAssetRequest,
  DeleteApplicationAssetResponse,
  GetOriginalApplicationAssetEditorResponse,
  ListApplicationAssetsResponse,
  PatchOriginalApplicationSettingsRequest,
  UpdateApplicationSettingsRequest,
  UpdateApplicationSettingsResponse,
  UploadApplicationAssetRequest,
  UploadApplicationAssetResponse
} from "@testcenter-rewrite-app/contracts";
import { requireBearerToken } from "./bearer-token.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";

type ApplicationChangesRequest = HttpRequest & {
  services: { applicationSettings: Pick<FirstSliceServices["applicationSettings"],
    | "deleteApplicationAsset"
    | "getOriginalApplicationAssetEditor"
    | "listApplicationAssets"
    | "patchOriginalApplicationSettings"
    | "updateApplicationSettings"
    | "uploadApplicationAsset"
  > };
  readApplicationSettingsRequestJsonBody: <T>() => Promise<T>;
  readOptionalRequestJsonBody: <T>() => Promise<T | null>;
};

export async function handleApplicationChangesHttp(input: ApplicationChangesRequest): Promise<boolean> {
  const {
    request,
    response,
    pathname,
    url,
    services,
    readApplicationSettingsRequestJsonBody,
    readOptionalRequestJsonBody
  } = input;

  if (
    request.method === "PATCH" &&
    (pathname === productionApiRoutes.admin.updateApplicationSettings ||
     pathname === productionApiRoutes.admin.patchOriginalApplicationSettings)
  ) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }
    const originalPatch = pathname === productionApiRoutes.admin.patchOriginalApplicationSettings;
    const body = await readApplicationSettingsRequestJsonBody<PatchOriginalApplicationSettingsRequest>();
    const fields = {
        sessionToken,
        appTitle: body.appTitle,
        mainLogo: body.mainLogo,
        themeName: body.themeName,
        introHtml: body.introHtml,
        legalNoticeHtml: body.legalNoticeHtml,
        privacyNotice: body.privacyNotice,
        accessibilityNotice: body.accessibilityNotice,
        customTexts: body.customTexts,
        assetAssignments: body.assetAssignments,
        globalWarningText: body.globalWarningText,
        globalWarningExpiresAt: body.globalWarningExpiresAt
      };
    const applicationSettings = originalPatch
      ? await services.applicationSettings.patchOriginalApplicationSettings({
          ...fields, assetAssignmentIds: body.assetAssignmentIds,
          expectedAssetAssignmentIds: body.expectedAssetAssignmentIds
        })
      : await services.applicationSettings.updateApplicationSettings({...fields,appTitle:(body as UpdateApplicationSettingsRequest).appTitle});
    sendJson<UpdateApplicationSettingsResponse>(response, 200, {
      applicationSettings
    });
    return true;
  }

  if (
    pathname === productionApiRoutes.admin.applicationAssets &&
    ["GET", "POST", "DELETE"].includes(request.method ?? "")
  ) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }
    if (request.method === "GET") {
      if (url.searchParams.get("includeAssignments") === "true") {
        response.setHeader("cache-control", "private, no-store");
        const editor = await services.applicationSettings.getOriginalApplicationAssetEditor({ sessionToken });
        sendJson<GetOriginalApplicationAssetEditorResponse>(response, 200, editor);
        return true;
      }
      const items = await services.applicationSettings.listApplicationAssets(
        { sessionToken }
      );
      sendJson<ListApplicationAssetsResponse>(response, 200, {
        items: items.map(({ dataBase64: _dataBase64, ...item }) => item)
      });
      return true;
    }
    if (request.method === "POST") {
      const body =
        await readApplicationSettingsRequestJsonBody<UploadApplicationAssetRequest>();
      const { dataBase64: _dataBase64, ...applicationAsset } =
        await services.applicationSettings.uploadApplicationAsset({
          sessionToken,
          originalName: body.originalName,
          mediaType: body.mediaType,
          dataBase64: body.dataBase64
        });
      sendJson<UploadApplicationAssetResponse>(response, 201, {
        applicationAsset
      });
      return true;
    }
    const applicationAssetId = url.searchParams
      .get("applicationAssetId")
      ?.trim();
    if (!applicationAssetId) {
      sendError(
        response,
        400,
        "application_asset_id_missing",
        "applicationAssetId is required."
      );
      return true;
    }
    const deletion = await readOptionalRequestJsonBody<DeleteApplicationAssetRequest>();
    const { dataBase64: _dataBase64, ...applicationAsset } =
      await services.applicationSettings.deleteApplicationAsset({
        sessionToken,
        applicationAssetId,
        cascadeAssignments:deletion?.cascadeAssignments
      });
    sendJson<DeleteApplicationAssetResponse>(response, 200, {
      applicationAsset
    });
    return true;
  }
  return false;
}
