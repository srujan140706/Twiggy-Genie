'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, getToken, type ProfileData } from '@/lib/api';
import { AppShell } from '@/components/AppShell';
import { ProfileSettings } from '@/components/ProfileSettings';

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileData | null>(null);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    apiFetch<ProfileData>('/api/profile')
      .then(setProfile)
      .catch(() => router.replace('/login'));
  }, [router]);

  return (
    <AppShell profile={profile}>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-xl font-bold text-white">Profile & Safety Rules</h1>
          <p className="mt-1 text-xs text-zinc-400">
            Dietary preferences and allergen restrictions are enforced deterministically across the REST API, AI Agent, and Remote MCP Server.
          </p>
          <div className="mt-6">
            {profile ? (
              <ProfileSettings profile={profile} onSaved={setProfile} />
            ) : (
              <div className="text-sm text-zinc-400">Loading profile…</div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
