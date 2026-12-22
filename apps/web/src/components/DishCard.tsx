'use client';

import { Clock, Flame, Plus, Star } from 'lucide-react';
import type { DishItem } from '@/lib/api';

export function DishCard({
  dish,
  onAdd,
  adding,
}: {
  dish: DishItem;
  onAdd?: (dishId: string) => void;
  adding?: boolean;
}) {
  const badgeClass =
    dish.vegType === 'veg'
      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
      : dish.vegType === 'egg'
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
        : 'bg-rose-500/15 text-rose-400 border-rose-500/30';

  return (
    <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-surface-700/80 bg-surface-900 p-3 transition-colors hover:border-surface-600">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="text-xs font-semibold text-white">{dish.name}</div>
          <span className="shrink-0 text-xs font-bold text-brand-400">₹{dish.price}</span>
        </div>
        <div className="mt-0.5 text-[11px] text-zinc-400">{dish.restaurantName}</div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${badgeClass}`}>
            {dish.jainFriendly ? 'Jain' : dish.vegType}
          </span>
          {dish.spiceLevel >= 3 && (
            <span className="flex items-center gap-0.5 rounded bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-medium text-orange-300">
              <Flame className="h-2.5 w-2.5" /> {dish.spiceLevel}/5
            </span>
          )}
          <span className="flex items-center gap-0.5 text-[10px] text-amber-400">
            <Star className="h-2.5 w-2.5 fill-amber-400" /> {dish.rating}
          </span>
          {dish.etaMinutes && (
            <span className="flex items-center gap-0.5 text-[10px] text-zinc-400">
              <Clock className="h-2.5 w-2.5" /> {dish.etaMinutes}m
            </span>
          )}
        </div>
      </div>

      {onAdd && (
        <button
          type="button"
          disabled={adding}
          onClick={() => onAdd(dish.dishId)}
          className="flex items-center justify-center gap-1 rounded-lg bg-brand-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-brand-400 transition-colors hover:bg-brand-500 hover:text-white disabled:opacity-50"
        >
          <Plus className="h-3 w-3" /> {adding ? 'Adding...' : 'Add to cart'}
        </button>
      )}
    </div>
  );
}
