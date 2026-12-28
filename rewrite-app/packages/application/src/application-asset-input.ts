import type { ApplicationAsset } from "@testcenter-rewrite-app/domain";
import { applicationAssetImageType } from "./application-asset-image.js";
import { FirstSliceError } from "./first-slice-error.js";

export const normalizeApplicationAssetInput = (input: {
  originalName: string;
  mediaType: string;
  dataBase64: string;
}): Pick<
  ApplicationAsset,
  "originalName" | "mediaType" | "dataBase64" | "byteLength"
> => {
  const originalName = input.originalName.split(/[\\/]/).at(-1) ?? "";
  if (!originalName || [...originalName].length > 255 || originalName.includes("\0")) {
    throw new FirstSliceError(
      400,
      "application_asset_name_invalid",
      "Application asset filenames must contain between 1 and 255 characters."
    );
  }
  const dataBase64 = input.dataBase64.replace(/\s+/g, "");
  if (
    !dataBase64 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      dataBase64
    )
  ) {
    throw new FirstSliceError(
      400,
      "application_asset_data_invalid",
      "Application asset data must be valid base64."
    );
  }
  const bytes = Buffer.from(dataBase64, "base64");
  if (bytes.length === 0 || bytes.length > 2 * 1024 * 1024) {
    throw new FirstSliceError(
      413,
      "application_asset_file_too_large",
      "Application assets must contain data and must not exceed 2 MiB."
    );
  }
  const mediaType = applicationAssetImageType(bytes);
  if (!mediaType) {
    throw new FirstSliceError(
      400,
      "application_asset_image_signature_invalid",
      "Application asset data must contain readable PNG, JPEG, or WebP image headers."
    );
  }
  if (!/\.(?:png|jpe?g|webp)$/i.test(originalName)) {
    throw new FirstSliceError(
      400,
      "application_asset_extension_invalid",
      "Application assets require a PNG, JPEG, or WebP filename extension."
    );
  }
  return {
    originalName,
    mediaType,
    dataBase64,
    byteLength: bytes.length
  };
};
