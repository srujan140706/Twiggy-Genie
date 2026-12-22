'use client';

import { Sparkles, User } from 'lucide-react';
import type { DishItem, OrderPreviewData, ToolTrace } from '@/lib/api';
import { DishCard } from './DishCard';
import { OrderPreview } from './OrderPreview';
import { StreamingResponse } from './StreamingResponse';
import { ToolCallTrace } from './ToolCallTrace';

export interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
  toolTraces?: ToolTrace[];
  recommendations?: DishItem[];
  preview?: OrderPreviewData | null;
}

function formatSimpleMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

export function MessageBubble({
  message,
  onAddDish,
  onConfirmPreview,
  placing,
}: {
  message: UiMessage;
  onAddDish?: (dishId: string) => void;
  onConfirmPreview?: (preview: OrderPreviewData, highValueConfirmed: boolean) => void;
  placing?: boolean;
}) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-500/20 text-brand-400 ring-1 ring-brand-500/30">
          <Sparkles className="h-4 w-4" />
        </div>
      )}

      <div className={`max-w-2xl ${isUser ? 'order-1' : 'flex-1'}`}>
        <div
          className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
            isUser
              ? 'bg-brand-500 text-white shadow-lg shadow-brand-600/20'
              : 'border border-surface-700/70 bg-surface-850 text-zinc-200'
          }`}
        >
          {message.streaming ? (
            <StreamingResponse text={message.content} />
          ) : (
            <div className="whitespace-pre-wrap">{formatSimpleMarkdown(message.content)}</div>
          )}
        </div>

        {!isUser && message.toolTraces && message.toolTraces.length > 0 && (
          <ToolCallTrace traces={message.toolTraces} />
        )}

        {!isUser && message.recommendations && message.recommendations.length > 0 && (
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {message.recommendations.map((d) => (
              <DishCard key={d.dishId} dish={d} onAdd={onAddDish} />
            ))}
          </div>
        )}

        {!isUser && message.preview && onConfirmPreview && (
          <OrderPreview
            preview={message.preview}
            placing={placing}
            onConfirm={(hv) => onConfirmPreview(message.preview!, hv)}
          />
        )}
      </div>

      {isUser && (
        <div className="order-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-800 text-zinc-300 ring-1 ring-surface-700">
          <User className="h-4 w-4" />
        </div>
      )}
    </div>
  );
}
