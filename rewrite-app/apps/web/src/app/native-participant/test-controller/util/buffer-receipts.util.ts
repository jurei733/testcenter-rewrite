import {
  bufferTypes, type BufferFlushEvent, type BufferFlushEventType
} from '../interfaces/test-controller.interfaces';

export function receiptKey({ type, id }: Pick<BufferFlushEvent, 'type' | 'id'>): string {
  return type + ':' + id;
}

/**
 * Each close owns its own set. Capture prior saves just before the close
 * signal, when a periodic flush might already have taken the last answer.
 * Subsequent edits belong to the next close.
 */
export function expectedBufferReceipts(id: string, stage: BufferFlushEventType) {
  const waiting = new Set(bufferTypes.map(type => receiptKey({ type, id })));
  return {
    includePending(saves: ReadonlySet<string>): void {
      if (stage === 'saved') saves.forEach(key => waiting.add(key));
    },
    completes(event: BufferFlushEvent): boolean {
      return event.event === stage && waiting.delete(receiptKey(event)) && waiting.size === 0;
    }
  };
}
