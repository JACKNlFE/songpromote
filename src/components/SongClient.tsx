"use client";

import { useEffect, useMemo, useState } from "react";
import { AppShell } from "./AppShell";

type Profile = Record<string, unknown>;
type Lead = {
  id: string;
  playlistName: string;
  playlistUrl: string | null;
  curatorName: string | null;
  fitScore: number;
  totalScore: number;
  submissionUrl: string | null;
  bestActionUrl: string | null;
  publicSubmissionEmail: string | null;
  submissionTier: string;
  submissionStatus: string;
  identityStatus: string;
  costType: string;
  matchReason: string;
  workflowStatus: string;
  actionable: boolean;
  researchQueue: boolean;
  checkedAt: string;
  flags: string[];
};

export function SongClient({ email, songId }: { email: string; songId: string }) {
  const [tab, setTab] = useState<"playlists" | "trends" | "audiences">("playlists");
  const [song, setSong] = useState<Record<string, unknown> | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileText, setProfileText] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [job, setJob] = useState<Record<string, unknown> | null>(null);
  const [events, setEvents] = useState<Array<{ message: string; createdAt: string }>>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [counts, setCounts] = useState({ verifiedOpen: 0, manualChecks: 0, contactOnly: 0, researchQueue: 0 });
  const [trends, setTrends] = useState<Array<Record<string, unknown>>>([]);
  const [segments, setSegments] = useState<Array<Record<string, unknown>>>([]);
  const [selected, setSelected] = useState<Lead | null>(null);
  const [evidence, setEvidence] = useState<Array<Record<string, unknown>>>([]);
  const [filter, setFilter] = useState({ status: "", freeOnly: false, saved: false, sort: "tier" });
  const [error, setError] = useState<string | null>(null);
  const [depth, setDepth] = useState("standard");
  const [branches, setBranches] = useState({ playlists: true, trends: false, audiences: false });
  const [budget, setBudget] = useState(3);

  async function refreshSong() {
    const res = await fetch(`/api/songs/${songId}`);
    const json = await res.json();
    if (res.ok) setSong(json.song);
  }

  async function refreshProfile() {
    const res = await fetch(`/api/songs/${songId}/profile`);
    if (!res.ok) return;
    const json = await res.json();
    if (!json.profile) return;
    const value = (json.profile.userCorrections ?? json.profile.profileJson) as Profile;
    setProfile(value);
    setProfileText(JSON.stringify(value, null, 2));
  }

  async function refreshResults() {
    const [p, t, a] = await Promise.all([
      fetch(`/api/songs/${songId}/playlists?sort=${filter.sort}`).then((r) => r.json()),
      fetch(`/api/songs/${songId}/trends`).then((r) => r.json()),
      fetch(`/api/songs/${songId}/audiences`).then((r) => r.json()),
    ]);
    setLeads(p.leads ?? []);
    setCounts(p.counts ?? counts);
    setTrends(t.trends ?? []);
    setSegments(a.segments ?? []);
  }

  useEffect(() => {
    void refreshSong();
    void refreshProfile();
    void refreshResults();
  }, [songId, filter.sort]);

  useEffect(() => {
    if (!jobId) return;
    const timer = setInterval(async () => {
      const [j, e] = await Promise.all([
        fetch(`/api/jobs/${jobId}`).then((r) => r.json()),
        fetch(`/api/jobs/${jobId}/events`).then((r) => r.json()),
      ]);
      setJob(j.job ?? null);
      setEvents(e.events ?? []);
      if (j.job && ["completed", "failed", "cancelled", "partial"].includes(j.job.status)) {
        clearInterval(timer);
        void refreshSong();
        void refreshProfile();
        void refreshResults();
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [jobId]);

  const visibleLeads = useMemo(() => {
    return leads.filter((lead) => {
      if (filter.status && lead.submissionStatus !== filter.status) return false;
      if (filter.freeOnly && lead.costType === "paid_review") return false;
      if (filter.saved && lead.workflowStatus !== "saved") return false;
      return true;
    });
  }, [leads, filter]);

  async function analyze() {
    setError(null);
    const res = await fetch(`/api/songs/${songId}/analyze`, { method: "POST" });
    const json = await res.json();
    if (!res.ok) return setError(json.error);
    setJobId(json.jobId);
  }

  async function saveProfile() {
    setError(null);
    const res = await fetch(`/api/songs/${songId}/profile`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: profileText,
    });
    const json = await res.json();
    if (!res.ok) return setError(json.error ?? "Could not save profile");
    await refreshProfile();
  }

  async function startResearch() {
    setError(null);
    const selectedBranches = Object.entries(branches)
      .filter(([, on]) => on)
      .map(([name]) => name);
    const res = await fetch(`/api/songs/${songId}/research`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        branches: selectedBranches.length ? selectedBranches : ["playlists"],
        depth,
        approveDeep: depth === "deep",
        budgetUsd: budget,
      }),
    });
    const json = await res.json();
    if (!res.ok) return setError(json.error);
    setJobId(json.jobId);
  }

  async function cancelJob() {
    if (!jobId) return;
    await fetch(`/api/jobs/${jobId}/cancel`, { method: "POST" });
  }

  async function openLead(lead: Lead) {
    setSelected(lead);
    const res = await fetch(`/api/songs/${songId}/playlists/${lead.id}`);
    const json = await res.json();
    setEvidence(json.evidence ?? []);
  }

  async function setWorkflow(lead: Lead, workflowStatus: string) {
    await fetch(`/api/songs/${songId}/playlists/${lead.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workflowStatus }),
    });
    await refreshResults();
  }

  async function recheck(lead: Lead) {
    await fetch(`/api/playlists/${lead.id}/recheck`, { method: "POST" });
    await refreshResults();
  }

  return (
    <AppShell email={email}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{String(song?.title ?? "Song")}</h1>
          <p className="text-sm text-[var(--muted)]">
            {String(song?.artist ?? "Unknown artist")} · {String(song?.status ?? "")}
          </p>
        </div>
        <div className="flex gap-2">
          <a className="rounded border border-[var(--line)] px-3 py-2 text-sm" href={`/api/songs/${songId}/export.csv`}>
            Export CSV
          </a>
          <button
            className="rounded border border-[var(--line)] px-3 py-2 text-sm"
            onClick={async () => {
              await fetch(`/api/songs/${songId}`, { method: "DELETE" });
              window.location.href = "/";
            }}
          >
            Delete song
          </button>
        </div>
      </div>

      {error ? <p className="mb-3 text-sm text-red-700">{error}</p> : null}

      <section className="mb-6 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
          <h2 className="font-semibold">1. Listen and review profile</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Native audio analysis uses GPT-6.3 Astra. Edit the JSON before research if anything is off.
          </p>
          <div className="mt-3 flex gap-2">
            <button className="rounded bg-[var(--accent)] px-3 py-2 text-sm text-white" onClick={analyze}>
              Analyze audio
            </button>
            <button className="rounded border border-[var(--line)] px-3 py-2 text-sm" onClick={saveProfile} disabled={!profile}>
              Save profile edits
            </button>
          </div>
          <textarea
            className="mt-3 h-64 w-full rounded border border-[var(--line)] p-2 font-mono text-xs"
            value={profileText}
            onChange={(e) => setProfileText(e.target.value)}
            placeholder="Profile appears after analysis."
          />
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
          <h2 className="font-semibold">2. Start bounded research</h2>
          <div className="mt-3 space-y-2 text-sm">
            <label className="flex gap-2">
              <input type="checkbox" checked={branches.playlists} onChange={(e) => setBranches({ ...branches, playlists: e.target.checked })} />
              Playlist matching
            </label>
            <label className="flex gap-2">
              <input type="checkbox" checked={branches.trends} onChange={(e) => setBranches({ ...branches, trends: e.target.checked })} />
              Trend matching
            </label>
            <label className="flex gap-2">
              <input type="checkbox" checked={branches.audiences} onChange={(e) => setBranches({ ...branches, audiences: e.target.checked })} />
              Audience targeting
            </label>
            <label className="block">
              Depth
              <select className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1" value={depth} onChange={(e) => setDepth(e.target.value)}>
                <option value="quick">Quick — 10 queries / 30 candidates</option>
                <option value="standard">Standard — 25 queries / 80 candidates</option>
                <option value="deep">Deep — higher caps, requires approval</option>
              </select>
            </label>
            <label className="block">
              Budget USD
              <input
                type="number"
                min={0.25}
                step={0.25}
                className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1"
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
              />
            </label>
          </div>
          <div className="mt-3 flex gap-2">
            <button className="rounded bg-[var(--accent)] px-3 py-2 text-sm text-white disabled:cursor-not-allowed disabled:opacity-50" onClick={startResearch} disabled={!profile}>
              Confirm budget and research
            </button>
            <button className="rounded border border-[var(--line)] px-3 py-2 text-sm" onClick={cancelJob} disabled={!jobId}>
              Cancel
            </button>
          </div>
          {job ? (
            <p className="mt-3 text-sm">
              Job {String(job.status)} · spent ${String(job.spentUsd)} / ${String(job.budgetUsd)}
            </p>
          ) : null}
          <ul className="mt-2 max-h-40 overflow-auto text-xs text-[var(--muted)]">
            {events.map((event, i) => (
              <li key={`${event.createdAt}-${i}`}>{event.message}</li>
            ))}
          </ul>
        </div>
      </section>

      <div className="mb-3 flex gap-2">
        {(["playlists", "trends", "audiences"] as const).map((name) => (
          <button
            key={name}
            className={`rounded px-3 py-1 text-sm ${tab === name ? "bg-[var(--accent)] text-white" : "border border-[var(--line)]"}`}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>

      {tab === "playlists" ? (
        <section className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
          <div className="mb-3 grid gap-2 sm:grid-cols-4">
            <div className="rounded border border-[var(--line)] p-2 text-sm">Verified open: {counts.verifiedOpen}</div>
            <div className="rounded border border-[var(--line)] p-2 text-sm">Manual checks: {counts.manualChecks}</div>
            <div className="rounded border border-[var(--line)] p-2 text-sm">Contact only: {counts.contactOnly}</div>
            <div className="rounded border border-[var(--line)] p-2 text-sm">Research queue: {counts.researchQueue}</div>
          </div>
          <div className="mb-3 flex flex-wrap gap-3 text-sm">
            <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })} className="rounded border border-[var(--line)] px-2 py-1">
              <option value="">All statuses</option>
              <option value="verified_open">Verified open</option>
              <option value="manual_check_required">Manual check</option>
              <option value="contact_only">Contact only</option>
              <option value="closed">Closed</option>
            </select>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={filter.freeOnly} onChange={(e) => setFilter({ ...filter, freeOnly: e.target.checked })} />
              Free only
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={filter.saved} onChange={(e) => setFilter({ ...filter, saved: e.target.checked })} />
              Saved
            </label>
            <select value={filter.sort} onChange={(e) => setFilter({ ...filter, sort: e.target.value })} className="rounded border border-[var(--line)] px-2 py-1">
              <option value="tier">Tier then score</option>
              <option value="fit">Best musical fit</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--line)]">
                  <th className="py-2">Playlist</th>
                  <th>Curator</th>
                  <th>Fit</th>
                  <th>Action</th>
                  <th>Fee</th>
                  <th>Status</th>
                  <th>Score</th>
                </tr>
              </thead>
              <tbody>
                {visibleLeads.map((lead) => (
                  <tr key={lead.id} className="border-b border-[var(--line)] align-top">
                    <td className="py-2">
                      <button className="text-left font-medium underline" onClick={() => openLead(lead)}>
                        {lead.playlistName}
                      </button>
                      <div className="text-xs text-[var(--muted)]">Tier {lead.submissionTier}</div>
                    </td>
                    <td>{lead.curatorName ?? "Unknown"}</td>
                    <td>{lead.fitScore}</td>
                    <td>
                      {lead.bestActionUrl ? (
                        <a className="text-[var(--accent)] underline" href={lead.bestActionUrl} target="_blank" rel="noreferrer">
                          {lead.submissionTier === "A" || lead.submissionTier === "B" ? "Open submission" : "Open contact"}
                        </a>
                      ) : (
                        "No route"
                      )}
                    </td>
                    <td>{lead.costType}</td>
                    <td>
                      {lead.submissionStatus}
                      <div className="text-xs text-[var(--muted)]">{lead.identityStatus}</div>
                    </td>
                    <td>{lead.totalScore}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visibleLeads.length ? <p className="mt-3 text-sm text-[var(--muted)]">No playlist leads yet. Zero verified matches is a valid result.</p> : null}
          </div>
          {selected ? (
            <div className="mt-4 rounded border border-[var(--line)] p-3">
              <h3 className="font-semibold">{selected.playlistName}</h3>
              <p className="mt-1 text-sm">{selected.matchReason}</p>
              <div className="mt-2 flex flex-wrap gap-2 text-sm">
                <button className="rounded border px-2 py-1" onClick={() => setWorkflow(selected, "saved")}>Save</button>
                <button className="rounded border px-2 py-1" onClick={() => setWorkflow(selected, "ignore")}>Ignore</button>
                <button className="rounded border px-2 py-1" onClick={() => setWorkflow(selected, "submitted_manually")}>Mark submitted</button>
                <button className="rounded border px-2 py-1" onClick={() => recheck(selected)}>Recheck link</button>
              </div>
              <ul className="mt-3 space-y-2 text-xs">
                {evidence.map((item) => (
                  <li key={String(item.id)}>
                    <a className="underline" href={String(item.sourceUrl)} target="_blank" rel="noreferrer">
                      {String(item.title || item.sourceUrl)}
                    </a>
                    <div>{String(item.snippet ?? "")}</div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {tab === "trends" ? (
        <section className="grid gap-3">
          {trends.map((trend) => (
            <article key={String(trend.id)} className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
              <h3 className="font-semibold">{String(trend.trendName)}</h3>
              <p className="text-sm text-[var(--muted)]">
                {String(trend.platform)} · {String(trend.label)} · {String(trend.publishedAt ?? "undated")}
              </p>
              <p className="mt-2 text-sm">{String(trend.whyFits)}</p>
              <p className="mt-2 text-sm">{String(trend.videoConcept)}</p>
              <p className="mt-1 text-xs">{String(trend.rightsNote)}</p>
            </article>
          ))}
          {!trends.length ? <p className="text-sm text-[var(--muted)]">No trend results yet.</p> : null}
        </section>
      ) : null}

      {tab === "audiences" ? (
        <section className="grid gap-3">
          {segments.map((segment) => (
            <article key={String(segment.id)} className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
              <h3 className="font-semibold">{String(segment.listenerType)}</h3>
              <p className="mt-2 text-sm">{String(segment.strategy)}</p>
              <p className="mt-2 text-xs">Observed: {(segment.observedFacts as string[] | undefined)?.join("; ")}</p>
              <p className="mt-1 text-xs">Hypotheses: {(segment.hypotheses as string[] | undefined)?.join("; ")}</p>
              <p className="mt-1 text-xs">Test: {String(segment.testIdea)}</p>
            </article>
          ))}
          {!segments.length ? <p className="text-sm text-[var(--muted)]">No audience segments yet.</p> : null}
        </section>
      ) : null}
    </AppShell>
  );
}
