"use client";

import { useEffect, useState } from "react";
import { AppShell } from "./AppShell";

export function SettingsClient({ email }: { email: string }) {
  const [data, setData] = useState<{ providers: Record<string, unknown>; notes: string[] } | null>(null);

  useEffect(() => {
    fetch("/api/settings/providers")
      .then((r) => r.json())
      .then(setData)
      .catch(() => undefined);
  }, []);

  return (
    <AppShell email={email}>
      <h1 className="text-2xl font-semibold">Provider status</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">Secrets are never displayed. Missing keys disable the matching live calls.</p>
      <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
        {data ? (
          <>
            <ul className="space-y-1 text-sm">
              {Object.entries(data.providers).map(([key, value]) => (
                <li key={key}>
                  <strong>{key}:</strong> {String(value)}
                </li>
              ))}
            </ul>
            <ul className="mt-4 list-disc pl-5 text-sm text-[var(--muted)]">
              {data.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </>
        ) : (
          <p>Loading…</p>
        )}
      </div>
    </AppShell>
  );
}
