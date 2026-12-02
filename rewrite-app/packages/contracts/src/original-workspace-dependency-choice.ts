export type OriginalWorkspaceDependencyChoice = {
  rootSourcePackageId: string;
  rootFileName: string;
  importJobId: string;
  revision: string;
  referencingFileName: string;
  dependencyReference: string;
  candidates: Array<{
    sourcePackageId: string;
    fileName: string;
    compatible: boolean;
  }>;
};

export type OriginalWorkspaceDependencyChoicesResponse = {
  choices: OriginalWorkspaceDependencyChoice[];
};

export type ResolveOriginalWorkspaceDependencyChoiceRequest = {
  rootSourcePackageId: string;
  importJobId: string;
  revision: string;
  selectedSourcePackageId: string;
};

export type ResolveOriginalWorkspaceDependencyChoiceResponse = {
  rootSourcePackageId: string;
  sourcePackageId: string;
  importJobId: string;
  contentReleaseId: string;
};
