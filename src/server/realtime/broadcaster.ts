import type { RealtimeMapEvent } from '../../shared/schemas.js';

export type RealtimeListener = (event: RealtimeMapEvent) => void;

export class EventBroadcaster {
  private readonly listeners = new Set<RealtimeListener>();

  subscribe(listener: RealtimeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(
    type: Exclude<RealtimeMapEvent['type'], 'connected'>,
    details?: { pointId?: string; actorEmail?: string },
  ): void {
    const event: RealtimeMapEvent = {
      type,
      ...(details?.pointId ? { pointId: details.pointId } : {}),
      ...(details?.actorEmail ? { actorEmail: details.actorEmail } : {}),
      timestamp: new Date().toISOString(),
    };

    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Ignore broken listener
      }
    }
  }

  get clientCount(): number {
    return this.listeners.size;
  }
}
