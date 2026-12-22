import { normalizeAllergens, resolveStricterDiet, type Diet, type ToolCallTraceEntry } from '@twiggy/shared';
import type { PrismaClient } from '@prisma/client';

export interface ConversationConstraints {
  diet?: Diet;
  extraAllergens: string[];
  maxBudget?: number;
  maxEtaMinutes?: number;
  minSpice?: number;
  maxSpice?: number;
  cuisine?: string;
  city?: string;
}

export interface PendingConfirmationState {
  confirmationId: string;
  expiresAt: string;
  total: number;
  requiresAdditionalConfirmation: boolean;
  highValueAcknowledged: boolean;
  restaurantName: string;
}

export interface StructuredConversationState {
  constraints: ConversationConstraints;
  lastRestaurantId?: string;
  lastDishIds: string[];
  pendingConfirmation?: PendingConfirmationState | null;
  lastOrderId?: string;
}

export interface ChatMessageRecord {
  role: 'user' | 'assistant';
  content: string;
  toolTraces?: ToolCallTraceEntry[];
  preview?: unknown;
  recommendations?: unknown[];
  createdAt: string;
}

export function createInitialState(): StructuredConversationState {
  return {
    constraints: {
      extraAllergens: [],
    },
    lastDishIds: [],
    pendingConfirmation: null,
  };
}

export function mergeConstraints(
  current: ConversationConstraints,
  profileDiet: Diet,
  patch: Partial<ConversationConstraints>,
): ConversationConstraints {
  const nextDiet = patch.diet
    ? resolveStricterDiet(current.diet ?? profileDiet, patch.diet)
    : current.diet;

  const extraAllergens = normalizeAllergens([
    ...(current.extraAllergens ?? []),
    ...(patch.extraAllergens ?? []),
  ]);

  return {
    diet: nextDiet,
    extraAllergens,
    maxBudget: patch.maxBudget !== undefined ? patch.maxBudget : current.maxBudget,
    maxEtaMinutes: patch.maxEtaMinutes !== undefined ? patch.maxEtaMinutes : current.maxEtaMinutes,
    minSpice: patch.minSpice !== undefined ? patch.minSpice : current.minSpice,
    maxSpice: patch.maxSpice !== undefined ? patch.maxSpice : current.maxSpice,
    cuisine: patch.cuisine !== undefined ? patch.cuisine : current.cuisine,
    city: patch.city !== undefined ? patch.city : current.city,
  };
}

export class ConversationStateManager {
  constructor(private readonly prisma: PrismaClient) {}

  async getOrCreate(userId: string, sessionId?: string) {
    if (sessionId) {
      const existing = await this.prisma.conversationSession.findUnique({
        where: { id: sessionId },
      });
      if (existing && existing.userId === userId) {
        return {
          id: existing.id,
          title: existing.title,
          state: (existing.stateJson as unknown as StructuredConversationState) ?? createInitialState(),
          messages: (existing.messages as unknown as ChatMessageRecord[]) ?? [],
        };
      }
    }

    const created = await this.prisma.conversationSession.create({
      data: {
        userId,
        title: 'New order chat',
        stateJson: createInitialState() as unknown as object,
        messages: [] as unknown as object,
      },
    });
    return {
      id: created.id,
      title: created.title,
      state: createInitialState(),
      messages: [] as ChatMessageRecord[],
    };
  }

  async save(
    userId: string,
    sessionId: string,
    state: StructuredConversationState,
    messages: ChatMessageRecord[],
    title?: string,
  ) {
    const existing = await this.prisma.conversationSession.findUnique({
      where: { id: sessionId },
    });
    if (!existing || existing.userId !== userId) {
      throw new Error('Conversation session not found or access denied');
    }
    await this.prisma.conversationSession.update({
      where: { id: sessionId },
      data: {
        ...(title ? { title: title.slice(0, 80) } : {}),
        stateJson: state as unknown as object,
        messages: messages.slice(-60) as unknown as object,
      },
    });
  }

  async listSessions(userId: string) {
    return this.prisma.conversationSession.findMany({
      where: { userId },
      select: { id: true, title: true, updatedAt: true, createdAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 20,
    });
  }
}
