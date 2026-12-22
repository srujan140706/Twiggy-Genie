'use client';

import { CheckCircle2, Clock, ShieldCheck, X } from 'lucide-react';
import type { OrderPreviewData } from '@/lib/api';

export function OrderPreview({
  preview,
  onConfirm,
  onDismiss,
  placing,
}: {
  preview: OrderPreviewData;
  onConfirm: (highValueConfirmed: boolean) => void;
  onDismiss?: () => void;
  placing?: boolean;
}) {
  return (
    <div className="mt-3 rounded-2xl border border-brand-500/40 bg-surface-900 p-4 shadow-xl shadow-black/30">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
            <ShieldCheck className="h-4 w-4" /> Verified Order Preview
          </div>
          <div className="mt-1 text-sm font-bold text-white">{preview.restaurant.name}</div>
          <div className="text-[11px] text-zinc-400">{preview.deliveryAddress}</div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg p-1 text-zinc-500 hover:bg-surface-800 hover:text-zinc-200"
            aria-label="Dismiss preview"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="mt-3 divide-y divide-surface-800 rounded-xl border border-surface-800 bg-surface-950/60">
        {preview.items.map((item) => (
          <div key={item.dishId} className="flex items-center justify-between px-3 py-2 text-xs">
            <div>
              <span className="font-semibold text-zinc-100">
                {item.quantity}× {item.dishName}
              </span>
              <span className="ml-2 text-[10px] uppercase text-emerald-400">
                {item.jainFriendly ? 'Jain' : item.vegType}
              </span>
            </div>
            <span className="font-semibold text-zinc-200">₹{item.lineTotal.toFixed(0)}</span>
          </div>
        ))}
      </div>

      <div className="mt-3 space-y-1 text-xs text-zinc-400">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>₹{preview.pricing.subtotal.toFixed(2)}</span>
        </div>
        <div className="flex justify-between">
          <span>Delivery fee</span>
          <span>₹{preview.pricing.deliveryFee.toFixed(2)}</span>
        </div>
        <div className="flex justify-between">
          <span>Platform fee</span>
          <span>₹{preview.pricing.platformFee.toFixed(2)}</span>
        </div>
        <div className="flex justify-between">
          <span>Taxes (GST 5%)</span>
          <span>₹{preview.pricing.tax.toFixed(2)}</span>
        </div>
        <div className="flex justify-between border-t border-surface-800 pt-2 text-sm font-bold text-white">
          <span>Total Payable</span>
          <span className="text-brand-400">₹{preview.pricing.total.toFixed(2)}</span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span className="flex items-center gap-1">
          <Clock className="h-3.5 w-3.5 text-brand-400" />
          {preview.eta.available && preview.eta.etaMinutes !== null
            ? `~${preview.eta.etaMinutes} min (${preview.eta.prepMinutes}m prep + ${preview.eta.travelMinutes}m travel)`
            : 'ETA pending exact address'}
        </span>
        <span className="font-mono text-[10px] text-zinc-500">
          {preview.confirmationId.slice(0, 14)}…
        </span>
      </div>

      {preview.requiresAdditionalConfirmation && (
        <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
          Total exceeds ₹{preview.highValueThreshold}. Additional explicit confirmation is required.
        </div>
      )}

      <button
        type="button"
        disabled={placing}
        onClick={() => onConfirm(preview.requiresAdditionalConfirmation)}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-brand-600/20 transition-colors hover:bg-brand-600 disabled:opacity-50"
      >
        <CheckCircle2 className="h-4 w-4" />
        {placing
          ? 'Placing order...'
          : preview.requiresAdditionalConfirmation
            ? `Confirm High-Value Order (₹${preview.pricing.total.toFixed(2)})`
            : `Confirm & Place Order (₹${preview.pricing.total.toFixed(2)})`}
      </button>
    </div>
  );
}
