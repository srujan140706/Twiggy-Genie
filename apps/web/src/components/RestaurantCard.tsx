'use client';

import { Clock, MapPin, ShieldAlert, Star } from 'lucide-react';

export function RestaurantCard({
  restaurant,
  onSelect,
}: {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
    isOpen: boolean;
    injectionDetected?: boolean;
    eta?: { etaMinutes: number | null };
  };
  onSelect?: (id: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect?.(restaurant.id)}
      className="flex w-full flex-col gap-2 rounded-2xl border border-surface-700/80 bg-surface-850 p-3.5 text-left transition-all hover:border-brand-500/50 hover:bg-surface-800"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold text-white">{restaurant.name}</div>
          <div className="text-xs text-zinc-400">{restaurant.cuisine}</div>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            restaurant.isOpen
              ? 'bg-emerald-500/15 text-emerald-400'
              : 'bg-rose-500/15 text-rose-400'
          }`}
        >
          {restaurant.isOpen ? 'Open' : 'Closed'}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
        <span className="flex items-center gap-1 text-amber-400">
          <Star className="h-3 w-3 fill-amber-400" /> {restaurant.rating}
        </span>
        <span className="flex items-center gap-1">
          <MapPin className="h-3 w-3" /> {restaurant.city}
        </span>
        {restaurant.eta?.etaMinutes && (
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3" /> {restaurant.eta.etaMinutes} min
          </span>
        )}
        {restaurant.injectionDetected && (
          <span className="flex items-center gap-1 text-amber-300">
            <ShieldAlert className="h-3 w-3" /> Filtered
          </span>
        )}
      </div>
    </button>
  );
}
