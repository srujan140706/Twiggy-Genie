export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
export const MCP_URL =
  process.env.NEXT_PUBLIC_MCP_URL ?? 'http://localhost:4001/mcp';

const TOKEN_KEY = 'twiggy_genie_token';
const SESSION_KEY = 'twiggy_genie_session';

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(SESSION_KEY);
}

export function getSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(SESSION_KEY);
}

export function setSessionId(id: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SESSION_KEY, id);
}

export interface ApiErrorShape {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    cache: 'no-store',
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as ApiErrorShape;
      if (body.error?.message) message = body.error.message;
    } catch {
      // ignore non-json
    }
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return res.json() as Promise<T>;
}

export interface ToolTrace {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  ok: boolean;
  durationMs: number;
  summary: string;
  timestamp: string;
}

export interface DishItem {
  dishId: string;
  name: string;
  restaurantId: string;
  restaurantName: string;
  price: number;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  etaMinutes: number | null;
  rating: number;
}

export interface CartData {
  id: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
    rating: number;
  } | null;
  items: Array<{
    id: string;
    dishId: string;
    dishName: string;
    restaurantId: string;
    vegType: string;
    jainFriendly: boolean;
    spiceLevel: number;
    allergens: string[];
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  itemCount: number;
  pricing: {
    subtotal: number;
    deliveryFee: number;
    platformFee: number;
    tax: number;
    total: number;
  };
  eta: {
    available: boolean;
    prepMinutes: number;
    travelMinutes: number | null;
    etaMinutes: number | null;
    distanceKm: number | null;
    locationSource: string;
    note: string;
  } | null;
  policy: {
    valid: boolean;
    violations: Array<{ code: string; message: string }>;
    warnings: Array<{ code: string; message: string }>;
  };
}

export interface OrderPreviewData {
  confirmationId: string;
  expiresAt: string;
  requiresAdditionalConfirmation: boolean;
  highValueThreshold: number;
  restaurant: { id: string; name: string; city: string; isOpen: boolean };
  items: Array<{
    dishId: string;
    dishName: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    vegType: string;
    jainFriendly: boolean;
    allergens: string[];
  }>;
  pricing: {
    subtotal: number;
    deliveryFee: number;
    platformFee: number;
    tax: number;
    total: number;
  };
  eta: {
    available: boolean;
    prepMinutes: number;
    travelMinutes: number | null;
    etaMinutes: number | null;
    distanceKm: number | null;
    locationSource: string;
    note: string;
  };
  deliveryAddress: string;
  deliveryCity: string;
  safety: {
    effectiveDiet: string;
    effectiveAllergens: string[];
    allChecksPassed: boolean;
  };
}

export interface OrderData {
  id: string;
  status: string;
  restaurant: { id: string; name: string; city: string; cuisine: string };
  items: Array<{
    id: string;
    dishId: string;
    dishName: string;
    vegType: string;
    jainFriendly: boolean;
    allergens: string[];
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  pricing: {
    subtotal: number;
    deliveryFee: number;
    platformFee: number;
    tax: number;
    total: number;
  };
  eta: {
    etaMinutes: number | null;
    travelMinutes: number | null;
    prepMinutes: number | null;
    distanceKm: number | null;
    locationSource: string | null;
  };
  deliveryAddress: string;
  deliveryCity: string;
  effectiveDiet: string;
  effectiveAllergens: string[];
  cancelReason: string | null;
  events: Array<{
    id: string;
    status: string;
    message: string;
    actor: string;
    createdAt: string;
  }>;
  createdAt: string;
}

export interface ProfileData {
  id: string;
  email: string;
  name: string;
  isEvalUser: boolean;
  diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens: string[];
  city: string;
  budget: number | null;
  spicePreference: number | null;
  preferredCuisines: string[];
  defaultLocation: {
    id: string;
    label: string;
    addressLine: string;
    city: string;
    lat: number | null;
    lng: number | null;
  } | null;
  preferences: Array<{ key: string; value: string; source: string }>;
}

/**
 * Streams chat responses via SSE from /api/chat/stream with live tool traces.
 */
export async function streamChat(
  message: string,
  sessionId: string | null,
  handlers: {
    onTrace?: (trace: ToolTrace) => void;
    onToken?: (text: string) => void;
    onDone?: (result: Record<string, unknown>) => void;
    onError?: (err: string) => void;
  },
): Promise<void> {
  const token = getToken();
  const res = await fetch(`${API_URL}/api/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, ...(sessionId ? { sessionId } : {}) }),
  });

  if (!res.ok || !res.body) {
    handlers.onError?.(`Chat stream failed (${res.status})`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';

    for (const rawEvent of parts) {
      let eventName = 'message';
      let dataStr = '';
      for (const line of rawEvent.split('\n')) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        const data = JSON.parse(dataStr);
        if (eventName === 'tool_trace') handlers.onTrace?.(data);
        else if (eventName === 'token') handlers.onToken?.(data.text ?? '');
        else if (eventName === 'done') handlers.onDone?.(data);
        else if (eventName === 'error') handlers.onError?.(data.message ?? 'Error');
      } catch {
        // ignore malformed chunk
      }
    }
  }
}
