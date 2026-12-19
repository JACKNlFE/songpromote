"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { AppShell } from "./AppShell";

type Song = {
  id: string;
  title: string | null;
  artist: string | null;
  status: string;
  createdAt: string;
};

export function HomeClient({ email }: { email: string }) {
  const [songs, setSongs] = useState<Song[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await fetch("/api/songs");
    const json = await res.json();
    if (res.ok) setSongs(json.songs);
  }

  useEffect(() => {
    void load();
  }, []);

  async function onUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    const res = await fetch("/api/songs", { method: "POST", body: form });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json.error ?? "Upload failed");
      return;
    }
    window.location.href = `/songs/${json.song.id}`;
  }

  return (
    <AppShell email={email}>
      <div className="grid min-w-0 gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <h1 className="text-2xl font-semibold">Upload a track</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            MP3 or WAV, up to 20 MB and 10 minutes. Playlist matching is the default research branch.
          </p>
          <form className="mt-4 grid gap-3" onSubmit={onUpload}>
            <input name="audio" type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" required className="w-full max-w-full" />
            <input name="title" placeholder="Track title" className="rounded border border-[var(--line)] px-3 py-2" />
            <input name="artist" placeholder="Artist" className="rounded border border-[var(--line)] px-3 py-2" />
            <input name="spotifyTrackUrl" placeholder="Spotify track link for manual submission handoff" className="rounded border border-[var(--line)] px-3 py-2" />
            <input name="comparableArtists" placeholder="Comparable artists, comma separated" className="rounded border border-[var(--line)] px-3 py-2" />
            <input name="targetRegions" placeholder="Target regions, comma separated" className="rounded border border-[var(--line)] px-3 py-2" />
            <input name="genreExclusions" placeholder="Genre exclusions, comma separated" className="rounded border border-[var(--line)] px-3 py-2" />
            <label className="flex items-center gap-2 text-sm">
              <input name="freeOnly" type="checkbox" defaultChecked value="true" />
              Prefer free submission routes
            </label>
            {error ? <p className="text-sm text-red-700">{error}</p> : null}
            <button disabled={busy} className="rounded bg-[var(--accent)] px-3 py-2 text-white">
              {busy ? "Uploading…" : "Upload and continue"}
            </button>
          </form>
        </section>
        <section className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <h2 className="text-xl font-semibold">History</h2>
          <ul className="mt-3 space-y-2">
            {songs.map((song) => (
              <li key={song.id} className="rounded border border-[var(--line)] px-3 py-2">
                <Link href={`/songs/${song.id}`} className="font-medium">
                  {song.title || "Untitled"} {song.artist ? `— ${song.artist}` : ""}
                </Link>
                <div className="text-xs text-[var(--muted)]">{song.status}</div>
              </li>
            ))}
            {!songs.length ? <li className="text-sm text-[var(--muted)]">No songs yet.</li> : null}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}
