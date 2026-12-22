'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, ClipboardList } from 'lucide-react';
import { apiFetch, getToken, type OrderData, type ProfileData } from '@/lib/api';
import { AppShell } from '@/components/AppShell';

export default function OrdersPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    Promise.all([
      apiFetch<ProfileData>('/api/profile'),
      apiFetch<{ orders: OrderData[] }>('/api/orders'),
    ])
      .then(([p, o]) => {
        setProfile(p);
        setOrders(o.orders);
      })
      .catch(() => router.replace('/login'))
      .finally(() => setLoading(false));
  }, [router]);

  return (
    <AppShell profile={profile}>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-3xl">
          <h1 className="text-xl font-bold text-white">Order History</h1>
          <p className="mt-1 text-xs text-zinc-400">
            Click any order to view live SSE tracking updates, simulate lifecycle events, or cancel.
          </p>

          <div className="mt-6 space-y-3">
            {loading ? (
              <div className="text-sm text-zinc-400">Loading orders…</div>
            ) : orders.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-surface-700 py-14 text-center">
                <ClipboardList className="h-9 w-9 text-zinc-600" />
                <div className="mt-3 text-sm font-semibold text-zinc-300">No orders yet</div>
                <Link
                  href="/"
                  className="mt-3 rounded-xl bg-brand-500 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-600"
                >
                  Start ordering with Genie
                </Link>
              </div>
            ) : (
              orders.map((order) => (
                <Link
                  key={order.id}
                  href={`/orders/${order.id}`}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-surface-700/80 bg-surface-900 p-4 transition-all hover:border-brand-500/40 hover:bg-surface-850"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-zinc-400">{order.id}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          order.status === 'CANCELLED'
                            ? 'bg-rose-500/15 text-rose-400'
                            : order.status === 'DELIVERED'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-brand-500/15 text-brand-400'
                        }`}
                      >
                        {order.status.replaceAll('_', ' ')}
                      </span>
                    </div>
                    <div className="mt-1 text-sm font-bold text-white">{order.restaurant.name}</div>
                    <div className="text-xs text-zinc-400">
                      {order.items.map((i) => `${i.quantity}× ${i.dishName}`).join(', ')}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-sm font-bold text-brand-400">
                        ₹{order.pricing.total.toFixed(2)}
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        {new Date(order.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-zinc-500" />
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
