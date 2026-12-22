'use client';

import { CheckCircle2, ChefHat, Clock, PackageCheck, Truck, XCircle } from 'lucide-react';
import type { OrderData } from '@/lib/api';

const STEPS = [
  { key: 'PLACED', label: 'Placed', icon: Clock },
  { key: 'ACCEPTED', label: 'Accepted', icon: CheckCircle2 },
  { key: 'PREPARING', label: 'Preparing', icon: ChefHat },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way', icon: Truck },
  { key: 'DELIVERED', label: 'Delivered', icon: PackageCheck },
];

export function OrderTracker({
  order,
  onAdvance,
  onCancel,
  busy,
}: {
  order: OrderData;
  onAdvance?: () => void;
  onCancel?: () => void;
  busy?: boolean;
}) {
  const isCancelled = order.status === 'CANCELLED';
  const activeIdx = STEPS.findIndex((s) => s.key === order.status);
  const canCancel = ['PLACED', 'ACCEPTED', 'PREPARING'].includes(order.status);
  const canAdvance = !isCancelled && order.status !== 'DELIVERED';

  return (
    <div className="rounded-2xl border border-surface-700/80 bg-surface-900 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-mono text-xs text-zinc-400">{order.id}</div>
          <h3 className="mt-0.5 text-lg font-bold text-white">{order.restaurant.name}</h3>
          <div className="text-xs text-zinc-400">
            {order.deliveryAddress} · {order.eta.etaMinutes ? `~${order.eta.etaMinutes} min ETA` : 'ETA N/A'}
          </div>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            isCancelled
              ? 'bg-rose-500/15 text-rose-400'
              : order.status === 'DELIVERED'
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-brand-500/15 text-brand-400'
          }`}
        >
          {order.status.replaceAll('_', ' ')}
        </span>
      </div>

      {isCancelled ? (
        <div className="mt-5 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          <XCircle className="h-4 w-4 shrink-0" />
          Order cancelled{order.cancelReason ? `: ${order.cancelReason}` : '.'}
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-5 gap-2">
          {STEPS.map((step, idx) => {
            const done = idx <= activeIdx;
            const Icon = step.icon;
            return (
              <div key={step.key} className="flex flex-col items-center text-center">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-full border transition-all ${
                    done
                      ? 'border-brand-400 bg-brand-500 text-white shadow-md shadow-brand-600/30'
                      : 'border-surface-700 bg-surface-850 text-zinc-500'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <span
                  className={`mt-2 text-[10px] font-medium ${
                    done ? 'text-zinc-100' : 'text-zinc-500'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {(onAdvance || onCancel) && (
        <div className="mt-5 flex flex-wrap gap-2 border-t border-surface-800 pt-4">
          {onAdvance && canAdvance && (
            <button
              type="button"
              disabled={busy}
              onClick={onAdvance}
              className="rounded-xl bg-brand-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
            >
              Simulate Next Status
            </button>
          )}
          {onCancel && canCancel && (
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
            >
              Cancel Order
            </button>
          )}
        </div>
      )}

      {/* Timeline events */}
      <div className="mt-5 space-y-2 border-t border-surface-800 pt-4">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
          Live Event Log
        </div>
        {order.events.map((evt) => (
          <div
            key={evt.id}
            className="flex items-start justify-between gap-3 rounded-lg bg-surface-850 px-3 py-2 text-xs"
          >
            <div>
              <span className="font-semibold text-brand-400">
                {evt.status.replaceAll('_', ' ')}
              </span>
              <span className="ml-2 text-zinc-300">{evt.message}</span>
            </div>
            <span className="shrink-0 text-[10px] text-zinc-500">
              {new Date(evt.createdAt).toLocaleTimeString()}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
