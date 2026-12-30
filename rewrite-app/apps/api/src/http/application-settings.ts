import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import type { GetApplicationSettingsResponse } from "@testcenter-rewrite-app/contracts";
import type { HttpRequest } from "./request.js";
import { sendJson } from "./responses.js";

type ApplicationSettingsRequest = HttpRequest & {
  services: { applicationSettings: Pick<FirstSliceServices["applicationSettings"], "getApplicationSettings"> };
};

export async function handleApplicationSettingsHttp(input: ApplicationSettingsRequest): Promise<boolean> {
  const { request, response, pathname, services } = input;

  if (
    request.method === "GET" &&
    pathname === productionApiRoutes.system.getApplicationSettings
  ) {
    const applicationSettings =
      await services.applicationSettings.getApplicationSettings();
    sendJson<GetApplicationSettingsResponse>(response, 200, {
      applicationSettings
    });
    return true;
  }
  return false;
}
