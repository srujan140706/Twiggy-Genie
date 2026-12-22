'use client';

import { useState } from 'react';
import { Save } from 'lucide-react';
import { apiFetch, type ProfileData } from '@/lib/api';

const ALLERGEN_OPTIONS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];
const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;

export function ProfileSettings({
  profile,
  onSaved,
}: {
  profile: ProfileData;
  onSaved: (p: ProfileData) => void;
}) {
  const [name, setName] = useState(profile.name);
  const [diet, setDiet] = useState<ProfileData['diet']>(profile.diet);
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [city, setCity] = useState(profile.city);
  const [budget, setBudget] = useState(profile.budget ? String(profile.budget) : '');
  const [addressLine, setAddressLine] = useState(profile.defaultLocation?.addressLine ?? '');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const updated = await apiFetch<ProfileData>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name,
          diet,
          allergens,
          city,
          budget: budget ? Number(budget) : null,
          addressLine: addressLine || null,
        }),
      });
      onSaved(updated);
      setMsg('Profile saved! All future searches & orders will enforce these safety rules.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="space-y-5 rounded-2xl border border-surface-700/80 bg-surface-900 p-6"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="text-xs font-medium text-zinc-400">Full Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-surface-700 bg-surface-950 px-3 py-2 text-sm text-white focus:border-brand-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="text-xs font-medium text-zinc-400">City</label>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-surface-700 bg-surface-950 px-3 py-2 text-sm text-white focus:border-brand-500 focus:outline-none"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="text-xs font-medium text-zinc-400">Dietary Restriction (Enforced)</label>
        <div className="mt-2 flex flex-wrap gap-2">
          {DIETS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDiet(d)}
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold uppercase transition-colors ${
                diet === d
                  ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                  : 'border-surface-700 bg-surface-950 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="text-xs font-medium text-zinc-400">Blocked Allergens (Fail-Closed)</label>
        <div className="mt-2 flex flex-wrap gap-2">
          {ALLERGEN_OPTIONS.map((a) => {
            const active = allergens.includes(a);
            return (
              <button
                key={a}
                type="button"
                onClick={() => toggleAllergen(a)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                  active
                    ? 'border-rose-500 bg-rose-500/20 text-rose-300'
                    : 'border-surface-700 bg-surface-950 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {active ? `✕ ${a.replace('_', ' ')}` : a.replace('_', ' ')}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="text-xs font-medium text-zinc-400">Default Budget (₹)</label>
          <input
            type="number"
            min={50}
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            placeholder="e.g. 500"
            className="mt-1.5 w-full rounded-xl border border-surface-700 bg-surface-950 px-3 py-2 text-sm text-white focus:border-brand-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="text-xs font-medium text-zinc-400">Delivery Address</label>
          <input
            value={addressLine}
            onChange={(e) => setAddressLine(e.target.value)}
            placeholder="Street, area, landmark"
            className="mt-1.5 w-full rounded-xl border border-surface-700 bg-surface-950 px-3 py-2 text-sm text-white focus:border-brand-500 focus:outline-none"
          />
        </div>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          {msg}
        </div>
      )}

      <button
        type="submit"
        disabled={saving}
        className="flex items-center gap-2 rounded-xl bg-brand-500 px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
      >
        <Save className="h-4 w-4" />
        {saving ? 'Saving...' : 'Save Safety Profile'}
      </button>
    </form>
  );
}
