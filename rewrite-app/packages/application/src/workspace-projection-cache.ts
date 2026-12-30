import type { Workspace } from '@testcenter-rewrite-app/domain';

export type WorkspaceScope = Pick<Workspace, 'tenantId' | 'workspaceId'>;

/** Private projections only. A missing stamp disables reuse across reads. */
export function createWorkspaceProjectionCache<Value>(limitBytes = 64 * 1024 * 1024) {
  const cache = new Map<string, {stamp: string; value: Value; bytes: number}>();
  const keyOf = (scope: WorkspaceScope) => JSON.stringify([scope.tenantId, scope.workspaceId]);
  let retainedBytes = 0;
  return {
    get(scope: WorkspaceScope, stamp: string | null | undefined): Value | undefined {
      if (!stamp) return undefined;
      const key = keyOf(scope);
      const entry = cache.get(key);
      if (entry?.stamp !== stamp) return undefined;
      cache.delete(key);
      cache.set(key, entry);
      return entry.value;
    },
    set(scope: WorkspaceScope, stamp: string, value: Value, bytes: number) {
      const key = keyOf(scope);
      retainedBytes -= cache.get(key)?.bytes ?? 0;
      cache.delete(key);
      if (bytes > limitBytes) return;
      cache.set(key, {stamp, value, bytes});
      retainedBytes += bytes;
      while (cache.size > 16 || retainedBytes > limitBytes) {
        const first = cache.keys().next().value!;
        retainedBytes -= cache.get(first)!.bytes;
        cache.delete(first);
      }
    }
  };
}
