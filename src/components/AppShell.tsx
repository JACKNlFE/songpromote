"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

export function AppShell({
  email,
  children,
}: {
  email?: string | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }
  return (
    <div className="min-h-screen">
      <header className="border-b border-[var(--line)] bg-[var(--card)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="text-lg font-semibold tracking-tight">
            Songpromote
          </Link>
          <nav className="flex flex-wrap items-center gap-3 text-sm">
            {email ? <Link href="/">Research</Link> : null}
            {email ? <Link href="/settings">Settings</Link> : null}
            {email ? <span className="max-w-[12rem] truncate text-[var(--muted)]">{email}</span> : null}
            {email ? (
              <button className="rounded border border-[var(--line)] px-2 py-1" onClick={logout}>
                Log out
              </button>
            ) : (
              <Link href="/login">Log in</Link>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
