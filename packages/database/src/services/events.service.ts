import { EventEmitter } from 'node:events';

export interface OrderLifecyclePayload {
  orderId: string;
  userId: string;
  status: string;
  message: string;
  actor: string;
  createdAt: string;
}

/**
 * Strict user-scoped event bus for real-time SSE order updates.
 * Channels are keyed by authenticated userId so cross-user leakage is impossible.
 */
export class OrderEventBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(200);
  }

  private channel(userId: string): string {
    return `order:${userId}`;
  }

  publish(event: OrderLifecyclePayload): void {
    this.emitter.emit(this.channel(event.userId), event);
  }

  subscribe(userId: string, listener: (event: OrderLifecyclePayload) => void): () => void {
    const ch = this.channel(userId);
    this.emitter.on(ch, listener);
    return () => {
      this.emitter.off(ch, listener);
    };
  }
}

export const globalOrderEventBus = new OrderEventBus();
