import type { CommerceServices } from '@twiggy/database';
import type { ParsedIntent } from './intent-parser.js';

export class MemoryManager {
  constructor(private readonly commerce: CommerceServices) {}

  async rememberFromIntent(userId: string, intent: ParsedIntent): Promise<void> {
    if (intent.cuisine) {
      await this.commerce.profile.setPreference(userId, 'last_cuisine', intent.cuisine, 'agent_memory');
    }
    if (intent.minSpice !== undefined && intent.minSpice >= 3) {
      await this.commerce.profile.setPreference(userId, 'spice_style', 'spicy', 'agent_memory');
    } else if (intent.maxSpice !== undefined && intent.maxSpice <= 2) {
      await this.commerce.profile.setPreference(userId, 'spice_style', 'mild', 'agent_memory');
    }
  }

  async getMemorySummary(userId: string): Promise<string[]> {
    const profile = await this.commerce.profile.getProfile(userId);
    const notes: string[] = [];
    notes.push(`Profile diet: ${profile.diet}`);
    if (profile.allergens.length > 0) {
      notes.push(`Blocked allergens: ${profile.allergens.join(', ')}`);
    }
    if (profile.budget) {
      notes.push(`Default budget: ₹${profile.budget}`);
    }
    for (const pref of profile.preferences) {
      notes.push(`${pref.key}: ${pref.value}`);
    }
    return notes;
  }
}
