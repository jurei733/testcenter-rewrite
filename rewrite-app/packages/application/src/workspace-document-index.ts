import type {SourcePackage, WorkspaceFileCatalog} from '@testcenter-rewrite-app/domain';
import {applyWorkspaceDefinitions, workspaceDefinitionChoices} from './workspace-definition-choice.js';
import {applyWorkspaceArchiveTimestamps} from './original-workspace-archive.js';
import {buildWorkspaceFileCatalog, literalResourceUnits, selectCurrentWorkspaceFiles,
  type WorkspaceCatalogInput} from './workspace-file-catalog.js';
import {createWorkspaceFilePublicationRevision} from './workspace-file-publication.js';
import {isBookletCandidate, readWorkspaceFileSnapshot, type WorkspaceFileReader} from './workspace-file-snapshot.js';
import type {FirstSliceRepository} from './ports/repository-contracts.js';
import {createWorkspaceProjectionCache, type WorkspaceScope} from './workspace-projection-cache.js';

type Reader = WorkspaceFileReader & Partial<Pick<FirstSliceRepository, 'getSourcePackageById'>>;
type FileRef = Pick<SourcePackage, 'sourcePackageId' | 'fileName'>;
type Catalog = {catalog: WorkspaceFileCatalog; units: ReturnType<typeof applyWorkspaceDefinitions>};
type Documents = {physical: FileRef[]; read: (id: string) => Promise<SourcePackage>};
type Index = Pick<Documents, 'physical'> & Catalog;
const changed = Symbol('workspace changed during document read');

/** Keep the dependency graph and file identities, never the source documents
 * themselves. A cached hit fetches only the requested files. A concurrent edit
 * retries once against a single consistent snapshot, including the selection. */
export function createWorkspaceDocumentIndex(repository: Reader, project: (source: SourcePackage) => WorkspaceCatalogInput) {
  const cache = createWorkspaceProjectionCache<Index>();
  const stamp = (scope: WorkspaceScope) => repository.getSourcePackageById
    ? repository.getWorkspaceFileVersion?.(scope.tenantId, scope.workspaceId) : undefined;

  const remember = (scope: WorkspaceScope, version: string, files: FileRef[], catalog: Catalog) => {
    const physical = files.map(({sourcePackageId, fileName}) => ({sourcePackageId, fileName}));
    const bytes = Buffer.byteLength(JSON.stringify([physical, catalog.catalog, [...catalog.units]]));
    cache.set(scope, version, {physical, ...catalog}, bytes);
  };

  function documents(scope: WorkspaceScope, version: string, physical: FileRef[]): Documents {
    return {physical, async read(id) {
      const file = physical.find(row => row.sourcePackageId === id);
      if (!file) throw changed;
      const source = await repository.getSourcePackageById!(id);
      if (!source || source.tenantId !== scope.tenantId || source.workspaceId !== scope.workspaceId ||
          source.sourcePackageId !== id || source.fileName !== file.fileName || source.status === 'rejected' ||
          await stamp(scope) !== version) throw changed;
      return source;
    }};
  }

  async function snapshot(scope: WorkspaceScope, version?: string | null) {
    const files = await readWorkspaceFileSnapshot(repository, scope, 'runtime');
    const physical = selectCurrentWorkspaceFiles(files.sourcePackages, files.activityEvents)
      .filter(source => source.status !== 'rejected');
    const key = version ?? createWorkspaceFilePublicationRevision(files);
    let known: Catalog | undefined = cache.get(scope, key);
    if (!known) {
      const projected = applyWorkspaceArchiveTimestamps(physical.map(project), files.activityEvents);
      const catalog = buildWorkspaceFileCatalog(projected, {
        requireDependencies: true, literalUnits: literalResourceUnits(files.activityEvents)
      });
      const units = applyWorkspaceDefinitions(catalog, workspaceDefinitionChoices(physical, files.activityEvents));
      known = {catalog, units};
      remember(scope, key, physical, known);
    }
    const byId = new Map(physical.map(source => [source.sourcePackageId, source]));
    return {...known, physical, read: async (id: string) => byId.get(id)!};
  }

  async function withCatalog<T>(scope: WorkspaceScope, use: (files: Documents & Catalog) => Promise<T>): Promise<T> {
    const version = await stamp(scope);
    const known = cache.get(scope, version);
    if (known && version) {
      try { return await use({...known, ...documents(scope, version, known.physical)}); }
      catch (error) { if (error !== changed) throw error; }
    }
    return use(await snapshot(scope, known ? null : version));
  }

  // Resource access must also work if an unrelated XML file is invalid. No
  // catalog validation or blob scan is necessary to resolve an allowed path.
  async function withResources<T>(scope: WorkspaceScope, use: (files: Documents) => Promise<T>): Promise<T> {
    const version = await stamp(scope);
    const known = cache.get(scope, version);
    const select = async (mode: 'metadata' | 'runtime') => {
      const files = await readWorkspaceFileSnapshot(repository, scope, mode);
      return selectCurrentWorkspaceFiles(files.sourcePackages, files.activityEvents)
        .filter(row => row.status !== 'rejected' && row.fileName.startsWith('Resource/'));
    };
    if (version) {
      const physical = known ? known.physical.filter(row => row.fileName.startsWith('Resource/')) : await select('metadata');
      try { return await use(documents(scope, version, physical)); }
      catch (error) { if (error !== changed) throw error; }
    }
    const physical = await select('runtime');
    return use({physical, read: async id => physical.find(row => row.sourcePackageId === id)!});
  }

  async function bookletLabels(scope: WorkspaceScope): Promise<Map<string, string>> {
    const version = await stamp(scope);
    const known = cache.get(scope, version);
    if (known) {
      return new Map(known.catalog.items.filter(file => file.fileType === 'Booklet' && /\.xml$/i.test(file.fileName))
        .map(file => [file.metadata.identifier, file.metadata.label]));
    }
    const files = await readWorkspaceFileSnapshot(repository, scope, 'booklet-labels');
    const catalog = buildWorkspaceFileCatalog(selectCurrentWorkspaceFiles(files.sourcePackages, files.activityEvents)
      .filter(isBookletCandidate).map(project).filter(file => file.fileType === 'Booklet'));
    return new Map(catalog.items.map(file => [file.metadata.identifier, file.metadata.label]));
  }

  return {remember, withCatalog, withResources, bookletLabels};
}

export type WorkspaceDocumentIndex = ReturnType<typeof createWorkspaceDocumentIndex>;
