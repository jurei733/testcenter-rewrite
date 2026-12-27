import type { SourcePackage, WorkspaceActivityEvent } from "@testcenter-rewrite-app/domain";
import type { OriginalRosterDependencyChoice } from "../source/workspace-dependencies.js";
import { workspaceDefinitionChoices } from "../workspace-definition-choice.js";

export function readOriginalRosterDependencyChoices(sources: SourcePackage[], events: WorkspaceActivityEvent[]) {
  const byId = new Map(sources.filter(source => source.status === 'accepted').map(source => [source.sourcePackageId,source]));
  const choices = new Map<string,{event:WorkspaceActivityEvent;choice:OriginalRosterDependencyChoice}>();
  for (const event of events) {
    const {rootSourcePackageId, originalDependencyChoice} = event.details;
    if (event.eventType !== 'source_package_assembled' || event.details.assemblyMode !== 'workspace_dependencies' ||
        typeof rootSourcePackageId !== 'string' || !byId.get(rootSourcePackageId)?.fileName.startsWith('Booklet/') ||
        !originalDependencyChoice || typeof originalDependencyChoice !== 'object') continue;
    const edge = originalDependencyChoice as Record<string,unknown>;
    const {referencingSourcePackageId, reference, selectedSourcePackageId} = edge;
    if (typeof referencingSourcePackageId !== 'string' || !byId.has(referencingSourcePackageId) || typeof reference !== 'string' ||
        typeof selectedSourcePackageId !== 'string' || !byId.has(selectedSourcePackageId)) continue;
    const prior = choices.get(rootSourcePackageId)?.event;
    if (prior && (prior.occurredAt > event.occurredAt || prior.occurredAt === event.occurredAt &&
        prior.activityEventId > event.activityEventId)) continue;
    choices.set(rootSourcePackageId,{event,choice:{rootSourcePackageId,referencingSourcePackageId,reference,selectedSourcePackageId}});
  }
  const result = new Map<string,OriginalRosterDependencyChoice | null>([...choices].map(([id,row])=>[id,row.choice]));
  for (const [id,choice] of workspaceDefinitionChoices(sources,events)) result.set(id,choice);
  return result;
}
