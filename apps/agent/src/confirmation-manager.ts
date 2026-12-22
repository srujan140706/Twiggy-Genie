import type { PendingConfirmationState } from './conversation-state.js';

export class ConfirmationManager {
  isValidPending(pending: PendingConfirmationState | null | undefined): boolean {
    if (!pending) return false;
    return new Date(pending.expiresAt).getTime() > Date.now();
  }

  needsHighValueSecondConfirmation(pending: PendingConfirmationState): boolean {
    return pending.requiresAdditionalConfirmation && !pending.highValueAcknowledged;
  }

  formatConfirmationPrompt(preview: {
    confirmationId: string;
    restaurant: { name: string };
    items: Array<{ dishName: string; quantity: number; lineTotal: number }>;
    pricing: { subtotal: number; deliveryFee: number; platformFee: number; tax: number; total: number };
    eta: { available: boolean; etaMinutes: number | null; prepMinutes: number; travelMinutes: number | null };
    requiresAdditionalConfirmation: boolean;
    highValueThreshold: number;
  }): string {
    const lines = preview.items
      .map((i) => `• ${i.quantity}× ${i.dishName} — ₹${i.lineTotal.toFixed(0)}`)
      .join('\n');
    const etaText =
      preview.eta.available && preview.eta.etaMinutes !== null
        ? `~${preview.eta.etaMinutes} min (${preview.eta.prepMinutes}m prep + ${preview.eta.travelMinutes}m travel)`
        : 'ETA pending exact address';
    const base =
      `Here is your verified order preview from **${preview.restaurant.name}**:\n${lines}\n\n` +
      `Subtotal: ₹${preview.pricing.subtotal.toFixed(2)} | Delivery: ₹${preview.pricing.deliveryFee.toFixed(2)} | ` +
      `Platform Fee: ₹${preview.pricing.platformFee.toFixed(2)} | Tax: ₹${preview.pricing.tax.toFixed(2)}\n` +
      `**Total Payable: ₹${preview.pricing.total.toFixed(2)}** | ETA: ${etaText}`;

    if (preview.requiresAdditionalConfirmation) {
      return (
        `${base}\n\n⚠️ **High-value order confirmation required:** Total exceeds ₹${preview.highValueThreshold}. ` +
        `Please reply **"confirm high-value order"** (or click Confirm High-Value Order) to proceed.`
      );
    }

    return `${base}\n\nReply **"yes"** or click **Confirm & Place Order** to place this order securely.`;
  }
}
