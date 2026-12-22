'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, Send, Sparkles } from 'lucide-react';
import {
  apiFetch,
  getSessionId,
  setSessionId,
  streamChat,
  type CartData,
  type OrderData,
  type OrderPreviewData,
  type ProfileData,
  type ToolTrace,
} from '@/lib/api';
import { MessageBubble, type UiMessage } from './MessageBubble';

const QUICK_PROMPTS = [
  'Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I am vegetarian',
  'Get me a light Jain lunch',
  'Make it two',
  'Show my cart',
];

export function ChatWindow({
  profile,
  onCartUpdated,
  onOrderPlaced,
  externalPreview,
  onClearExternalPreview,
}: {
  profile: ProfileData;
  onCartUpdated: (cart: CartData) => void;
  onOrderPlaced: (order: OrderData) => void;
  externalPreview?: OrderPreviewData | null;
  onClearExternalPreview?: () => void;
}) {
  const [messages, setMessages] = useState<UiMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        `Namaste **${profile.name}**! I'm **Twiggy Genie**. Your safety rules are active ` +
        `(**${profile.diet}**${profile.allergens.length ? `, no ${profile.allergens.join(', ')}` : ''}, **${profile.city}**).\n` +
        `Tell me what you're craving — in English or Hinglish — and I'll search live menus, verify every dish, and wait for your confirmation before placing an order.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [sessionId, setLocalSessionId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLocalSessionId(getSessionId());
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (externalPreview) {
      setMessages((prev) => [
        ...prev,
        {
          id: `ext-prev-${Date.now()}`,
          role: 'assistant',
          content: `Here is your live verified order preview from **${externalPreview.restaurant.name}**. Please confirm to place the order securely.`,
          preview: externalPreview,
        },
      ]);
      onClearExternalPreview?.();
    }
  }, [externalPreview, onClearExternalPreview]);

  const sendMessage = async (textToSend?: string) => {
    const text = (textToSend ?? input).trim();
    if (!text || sending) return;
    setInput('');
    setSending(true);

    const userMsg: UiMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
    };
    const asstId = `a-${Date.now() + 1}`;
    const asstPlaceholder: UiMessage = {
      id: asstId,
      role: 'assistant',
      content: '',
      streaming: true,
      toolTraces: [],
    };
    setMessages((prev) => [...prev, userMsg, asstPlaceholder]);

    const liveTraces: ToolTrace[] = [];
    let streamedText = '';

    await streamChat(text, sessionId, {
      onTrace: (trace) => {
        liveTraces.push(trace);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === asstId ? { ...m, toolTraces: [...liveTraces] } : m,
          ),
        );
      },
      onToken: (chunk) => {
        streamedText += chunk;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === asstId ? { ...m, content: streamedText } : m,
          ),
        );
      },
      onDone: (result) => {
        const sid = result.sessionId as string | undefined;
        if (sid) {
          setLocalSessionId(sid);
          setSessionId(sid);
        }
        if (result.cart) onCartUpdated(result.cart as CartData);
        if (result.order) onOrderPlaced(result.order as OrderData);

        setMessages((prev) =>
          prev.map((m) =>
            m.id === asstId
              ? {
                  ...m,
                  content: (result.reply as string) ?? streamedText,
                  streaming: false,
                  toolTraces: (result.toolTraces as ToolTrace[]) ?? liveTraces,
                  recommendations: (result.recommendations as UiMessage['recommendations']) ?? [],
                  preview: (result.preview as OrderPreviewData | null) ?? null,
                }
              : m,
          ),
        );
      },
      onError: (errMsg) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === asstId
              ? { ...m, content: `Error: ${errMsg}`, streaming: false }
              : m,
          ),
        );
      },
    });

    setSending(false);
  };

  const handleAddDish = async (dishId: string) => {
    try {
      const updated = await apiFetch<CartData>('/api/cart/items', {
        method: 'POST',
        body: JSON.stringify({ dishId, quantity: 1, replaceIfDifferentRestaurant: true }),
      });
      onCartUpdated(updated);
      setMessages((prev) => [
        ...prev,
        {
          id: `add-${Date.now()}`,
          role: 'assistant',
          content: `Added to your cart! Total is now **₹${updated.pricing.total.toFixed(2)}** (${updated.itemCount} item${updated.itemCount === 1 ? '' : 's'}). Click **Preview & Confirm Order** when ready.`,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `Safety check blocked adding that dish: ${err instanceof Error ? err.message : 'Unknown error'}`,
        },
      ]);
    }
  };

  const handleConfirmPreview = async (
    preview: OrderPreviewData,
    highValueConfirmed: boolean,
  ) => {
    setPlacing(true);
    try {
      const order = await apiFetch<OrderData>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          confirmationId: preview.confirmationId,
          highValueConfirmed,
        }),
      });
      onOrderPlaced(order);
      const freshCart = await apiFetch<CartData>('/api/cart');
      onCartUpdated(freshCart);
      setMessages((prev) => [
        ...prev,
        {
          id: `ord-${Date.now()}`,
          role: 'assistant',
          content:
            `Order **${order.id}** placed securely at **${order.restaurant.name}**!\n` +
            `Status: **${order.status}** · Total: **₹${order.pricing.total.toFixed(2)}** · ` +
            `Visit **Orders** to watch live SSE tracking updates.`,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `ord-err-${Date.now()}`,
          role: 'assistant',
          content: `Could not place order: ${err instanceof Error ? err.message : 'Unknown error'}`,
        },
      ]);
    } finally {
      setPlacing(false);
    }
  };

  const startVoiceInput = () => {
    const SpeechRec =
      (window as unknown as Record<string, new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; start: () => void }>).SpeechRecognition ||
      (window as unknown as Record<string, new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; start: () => void }>).webkitSpeechRecognition;
    if (!SpeechRec) return;
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript;
      if (transcript) setInput(transcript);
    };
    rec.start();
  };

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-surface-700/70 bg-surface-900/60 px-5 py-3.5 backdrop-blur">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-brand-400" />
          <h1 className="text-sm font-bold text-white">Genie AI Concierge</h1>
        </div>
        <span className="text-[11px] text-zinc-400">
          Live tools · Deterministic safety engine
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 md:px-6">
        {messages.map((m) => (
          <MessageBubble
            key={m.id}
            message={m}
            onAddDish={handleAddDish}
            onConfirmPreview={handleConfirmPreview}
            placing={placing}
          />
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Quick Prompts */}
      {messages.length <= 2 && (
        <div className="flex gap-2 overflow-x-auto px-4 pb-2 md:px-6">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => sendMessage(prompt)}
              className="shrink-0 rounded-full border border-surface-700 bg-surface-850 px-3 py-1.5 text-[11px] text-zinc-300 transition-colors hover:border-brand-500/50 hover:text-white"
            >
              {prompt.length > 52 ? `${prompt.slice(0, 52)}…` : prompt}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="border-t border-surface-700/70 bg-surface-900/80 p-3 md:p-4"
      >
        <div className="flex items-center gap-2 rounded-2xl border border-surface-700 bg-surface-950 px-3 py-2 focus-within:border-brand-500">
          <button
            type="button"
            onClick={startVoiceInput}
            title="Voice input (Web Speech API)"
            className="rounded-xl p-1.5 text-zinc-400 hover:bg-surface-800 hover:text-brand-400"
          >
            <Mic className="h-4 w-4" />
          </button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Order something spicy under ₹300, no peanuts, veg..."
            className="flex-1 bg-transparent text-sm text-white placeholder-zinc-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="flex items-center gap-1.5 rounded-xl bg-brand-500 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-600 disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
