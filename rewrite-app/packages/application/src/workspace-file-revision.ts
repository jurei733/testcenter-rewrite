import type {Hash} from 'node:crypto';
import type {SourcePackage} from '@testcenter-rewrite-app/domain';

type Reference = Pick<SourcePackage, 'sourcePackageId'|'fileName'|'mediaType'|'sourceDocument'|'status'>;

/** Both persisted revisions use this exact column order, followed by status
 * and their own flags. Stream large plain documents without constructing a
 * duplicate JSON string of every player and generated archive in a workspace. */
export function appendWorkspaceSourceRows(hash: Hash, rows: readonly Reference[]): void {
  hash.update('[');
  for (const [index, reference] of rows.entries()) {
    if (index) hash.update(',');
    const {sourcePackageId, fileName, mediaType, sourceDocument, ...state} = reference;
    if (typeof sourceDocument === 'string' && sourceDocument.length >= 16_384 &&
        !/["\\\u0000-\u001f\ud800-\udfff]/.test(sourceDocument)) {
      // Only stream strings for which JSON.stringify would emit no escapes.
      hash.update(JSON.stringify({sourcePackageId, fileName, mediaType}).slice(0, -1))
        .update(',"sourceDocument":"').update(sourceDocument).update('",')
        .update(JSON.stringify(state).slice(1));
    } else {
      hash.update(JSON.stringify(reference));
    }
  }
  hash.update(']');
}
