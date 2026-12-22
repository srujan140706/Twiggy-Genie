'use client';

import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import type { CartData, ProfileData } from '@/lib/api';
import { SafetyIndicator } from './SafetyIndicator';

export function CartPanel({
  cart,
  profile,
  onUpdateQty,
  onRemove,
  onPreview,
  loading,
}: {
  cart: CartData | null;
  profile: ProfileData | null;
  onUpdateQty: (itemId: string, quantity: number) => void;
  onRemove: (itemId: string) => void;
  onPreview: () => void;
  loading?: boolean;
}) {
  const hasItems = cart && cart.items.length > 0;

  return (
    <div className="flex h-full flex-col border-l border-surface-700/70 bg-surface-900/80">
      <div className="flex items-center justify-between border-b border-surface-700/70 px-4 py-4">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-brand-400" />
          <h2 className="text-sm font-bold text-white">Your Cart</h2>
        </div>
        <span className="rounded-full bg-surface-800 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-300">
          {cart?.itemCount ?? 0} item{cart?.itemCount === 1 ? '' : 's'}
        </span>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {profile && (
          <SafetyIndicator
            diet={profile.diet}
            allergens={profile.allergens}
            valid={!hasItems || (cart?.policy.valid ?? true)}
            issues={cart?.policy.violations.map((v) => v.message) ?? []}
          />
        )}

        {!hasItems ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-surface-700 px-4 py-12 text-center">
            <ShoppingBag className="h-8 w-8 text-zinc-600" />
            <div className="mt-3 text-xs font-semibold text-zinc-300">Cart is empty</div>
            <div className="mt-1 text-[11px] text-zinc-500">
              Ask Genie to find safe dishes or click &ldquo;Add to cart&rdquo; on any recommendation.
            </div>
          </div>
        ) : (
          <>
            {cart.restaurant && (
              <div className="rounded-xl bg-surface-850 px-3 py-2">
                <div className="text-xs font-semibold text-white">{cart.restaurant.name}</div>
                <div className="text-[11px] text-zinc-400">
                  {cart.restaurant.cuisine} · {cart.restaurant.city}
                  {cart.eta?.etaMinutes ? ` · ~${cart.eta.etaMinutes} min ETA` : ''}
                </div>
              </div>
            )}

            <div className="space-y-2">
              {cart.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-surface-700/80 bg-surface-850 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">
                        {item.dishName}
                      </div>
                      <div className="mt-0.5 text-[10px] text-zinc-400">
                        ₹{item.unitPrice} each ·{' '}
                        <span className="uppercase text-emerald-400">
                          {item.jainFriendly ? 'Jain' : item.vegType}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemove(item.id)}
                      className="rounded-lg p-1 text-zinc-500 hover:bg-surface-800 hover:text-rose-400"
                      aria-label={`Remove ${item.dishName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-1 rounded-lg border border-surface-700 bg-surface-900 p-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          item.quantity > 1
                            ? onUpdateQty(item.id, item.quantity - 1)
                            : onRemove(item.id)
                        }
                        className="rounded-md p-1 text-zinc-400 hover:bg-surface-800 hover:text-white"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="min-w-[24px] text-center text-xs font-semibold text-white">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, item.quantity + 1)}
                        className="rounded-md p-1 text-zinc-400 hover:bg-surface-800 hover:text-white"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="text-xs font-bold text-zinc-100">
                      ₹{item.lineTotal.toFixed(0)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {hasItems && (
        <div className="border-t border-surface-700/70 bg-surface-900 p-4">
          <div className="space-y-1 text-xs text-zinc-400">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>₹{cart.pricing.subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>Delivery + Platform</span>
              <span>₹{(cart.pricing.deliveryFee + cart.pricing.platformFee).toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>Tax (5%)</span>
              <span>₹{cart.pricing.tax.toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-t border-surface-800 pt-2 text-sm font-bold text-white">
              <span>Total</span>
              <span className="text-brand-400">₹{cart.pricing.total.toFixed(2)}</span>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onPreview}
            className="mt-3 w-full rounded-xl bg-brand-500 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-brand-600/20 transition-colors hover:bg-brand-600 disabled:opacity-50"
          >
            {loading ? 'Validating...' : 'Preview & Confirm Order'}
          </button>
        </div>
      )}
    </div>
  );
}
