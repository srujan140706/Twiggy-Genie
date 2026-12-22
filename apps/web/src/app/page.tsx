'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  apiFetch,
  getToken,
  type CartData,
  type OrderData,
  type OrderPreviewData,
  type ProfileData,
} from '@/lib/api';
import { AppShell } from '@/components/AppShell';
import { CartPanel } from '@/components/CartPanel';
import { ChatWindow } from '@/components/ChatWindow';

export default function HomePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [cart, setCart] = useState<CartData | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [externalPreview, setExternalPreview] = useState<OrderPreviewData | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    Promise.all([
      apiFetch<ProfileData>('/api/profile'),
      apiFetch<CartData>('/api/cart'),
    ])
      .then(([p, c]) => {
        setProfile(p);
        setCart(c);
      })
      .catch(() => {
        router.replace('/login');
      })
      .finally(() => setLoading(false));
  }, [router]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleUpdateQty = async (itemId: string, quantity: number) => {
    try {
      const updated = await apiFetch<CartData>(`/api/cart/items/${itemId}`, {
        method: 'PUT',
        body: JSON.stringify({ quantity }),
      });
      setCart(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleRemove = async (itemId: string) => {
    try {
      const updated = await apiFetch<CartData>(`/api/cart/items/${itemId}`, {
        method: 'DELETE',
      });
      setCart(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Remove failed');
    }
  };

  const handlePreview = async () => {
    setPreviewBusy(true);
    try {
      const prev = await apiFetch<OrderPreviewData>('/api/orders/preview', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setExternalPreview(prev);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Preview blocked by safety policy');
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleOrderPlaced = (order: OrderData) => {
    showToast(`Order ${order.id} placed (${order.status})`);
  };

  if (loading || !profile) {
    return (
      <div className="flex h-screen items-center justify-center bg-surface-950 text-sm text-zinc-400">
        Loading Twiggy Genie…
      </div>
    );
  }

  return (
    <AppShell profile={profile}>
      {toast && (
        <div className="fixed right-5 top-5 z-50 rounded-xl border border-brand-500/40 bg-surface-900 px-4 py-2.5 text-xs font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_340px]">
        <div className="min-h-0 overflow-hidden">
          <ChatWindow
            profile={profile}
            onCartUpdated={setCart}
            onOrderPlaced={handleOrderPlaced}
            externalPreview={externalPreview}
            onClearExternalPreview={() => setExternalPreview(null)}
          />
        </div>
        <div className="hidden min-h-0 lg:block">
          <CartPanel
            cart={cart}
            profile={profile}
            onUpdateQty={handleUpdateQty}
            onRemove={handleRemove}
            onPreview={handlePreview}
            loading={previewBusy}
          />
        </div>
      </div>
    </AppShell>
  );
}
