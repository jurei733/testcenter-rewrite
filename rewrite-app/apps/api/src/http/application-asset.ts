import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import type { HttpRequest } from "./request.js";
import { buildAttachmentContentDisposition, sendAsset, sendError } from "./responses.js";

type ApplicationAssetRequest = HttpRequest & {
  services: { applicationSettings: Pick<FirstSliceServices["applicationSettings"], "getApplicationAsset"> };
};

export async function handleApplicationAssetHttp(input: ApplicationAssetRequest): Promise<boolean> {
  const { request, response, pathname, url, services } = input;

  if (
    request.method === "GET" &&
    pathname === productionApiRoutes.system.getApplicationAsset
  ) {
    const applicationAssetId = url.searchParams
      .get("applicationAssetId")
      ?.trim();
    const originalName = url.searchParams.get("originalName") ?? undefined;
    if (!applicationAssetId && !originalName) {
      sendError(
        response,
        400,
        "application_asset_id_missing",
        "applicationAssetId or originalName is required."
      );
      return true;
    }
    const applicationAsset =
      await services.applicationSettings.getApplicationAsset({
        applicationAssetId,
        originalName
      });
    sendAsset(
      response,
      200,
      applicationAsset.mediaType,
      Buffer.from(applicationAsset.dataBase64, "base64"),
      {
        "cache-control": "public, max-age=300",
        "content-disposition": buildAttachmentContentDisposition(
          applicationAsset.originalName, false, "inline"
        )
      }
    );
    return true;
  }
  return false;
}
