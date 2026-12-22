'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowLeft, Radio } from 'lucide-react';
import {
  API_URL,
  apiFetch,
  getToken,
  type OrderData,
  type ProfileData,
} from '@/lib/api';
import { AppShell } from '@/components/AppShell';
import { ConfirmationDialog } from '@/components/ConfirmationDialog';
import { OrderTracker } from '@/components/OrderTracker';

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [order, setOrder] = useState<OrderData | null>(null);
  const [busy, setBusy] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const loadOrder = () =>
    apiFetch<OrderData>(`/api/orders/${id}`).then(setOrder);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    Promise.all([apiFetch<ProfileData>('/api/profile'), loadOrder()])
      .then(([p]) => setProfile(p))
      .catch(() => router.replace('/orders'));

    // Subscribe to user-scoped live SSE order updates
    const es = new EventSource(
      `${API_URL}/api/orders/events?token=${encodeURIComponent(token)}`,
    );
    es.addEventListener('connected', () => setSseConnected(true));
    es.addEventListener('order_update', (e) => {
      try {
        const evt = JSON.parse((e as MessageEvent).data) as { orderId: string };
        if (evt.orderId === id) {
          loadOrder().catch(() => {});
        }
      } catch {
        // ignore
      }
    });
    es.onerror = () => setSseConnected(false);
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, router]);

  const handleAdvance = async () => {
    setBusy(true);
    try {
      const updated = await apiFetch<OrderData>(`/api/orders/${id}/advance`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setOrder(updated);
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    try {
      const updated = await apiFetch<OrderData>(`/api/orders/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled from order details page' }),
      });
      setOrder(updated);
      setCancelOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell profile={profile}>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="flex items-center justify-between">
            <Link
              href="/orders"
              className="flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" /> Back to orders
            </Link>
            <span
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                sseConnected
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-surface-800 text-zinc-400'
              }`}
            >
              <Radio className="h-3 w-3" />
              {sseConnected ? 'Live SSE Connected' : 'Connecting…'}
            </span>
          </div>

          {order ? (
            <>
              <OrderTracker
                order={order}
                onAdvance={handleAdvance}
                onCancel={() => setCancelOpen(true)}
                busy={busy}
              />

              <div className="rounded-2xl border border-surface-700/80 bg-surface-900 p-5">
                <h4 className="text-sm font-bold text-white">Order Snapshot</h4>
                <div className="mt-3 divide-y divide-surface-800">
                  {order.items.map((item) => (
                    <div key={item.id} className="flex items-center justify-between py-2.5 text-xs">
                      <div>
                        <span className="font-semibold text-zinc-100">
                          {item.quantity}× {item.dishName}
                        </span>
                        <span className="ml-2 text-[10px] uppercase text-emerald-400">
                          {item.jainFriendly ? 'Jain' : item.vegType}
                        </span>
                      </div>
                      <span className="font-semibold text-zinc-200">
                        ₹{item.lineTotal.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 space-y-1 border-t border-surface-800 pt-3 text-xs text-zinc-400">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span>₹{order.pricing.subtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Delivery Fee</span>
                    <span>₹{order.pricing.deliveryFee.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Platform Fee</span>
                    <span>₹{order.pricing.platformFee.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Tax</span>
                    <span>₹{order.pricing.tax.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between pt-1 text-sm font-bold text-white">
                    <span>Total Paid</span>
                    <span className="text-brand-400">₹{order.pricing.total.toFixed(2)}</span>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="text-sm text-zinc-400">Loading order details…</div>
          )}
        </div>
      </div>

      <ConfirmationDialog
        open={cancelOpen}
        title="Cancel this order?"
        description="This action cancels the order immediately and records the event in your order timeline."
        confirmLabel="Yes, cancel order"
        destructive
        loading={busy}
        onConfirm={handleCancel}
        onCancel={() => setCancelOpen(false)}
      />
    </AppShell>
  );
}
