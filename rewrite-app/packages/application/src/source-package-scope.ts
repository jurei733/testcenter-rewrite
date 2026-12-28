import type { SourcePackage } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";

export const requireSourcePackage = async (
  repository: Pick<FirstSliceRepository, "getSourcePackageById">,
  sourcePackageId: string
): Promise<SourcePackage> => {
  const sourcePackage = await repository.getSourcePackageById(sourcePackageId);

  if (!sourcePackage) {
    throw new FirstSliceError(
      404,
      "source_package_not_found",
      `Source package '${sourcePackageId}' was not found.`
    );
  }

  return sourcePackage;
};
