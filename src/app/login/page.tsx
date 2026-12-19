"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const res = await fetch(mode === "login" ? "/api/auth/login" : "/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: form.get("email"),
        password: form.get("password"),
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "Authentication failed");
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-md rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
        <h1 className="text-2xl font-semibold">{mode === "login" ? "Log in" : "Create account"}</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Research stays scoped to your account. The app never submits pitches or sends DMs for you.
        </p>
        <form className="mt-4 space-y-3" onSubmit={onSubmit}>
          <label className="block text-sm">
            Email
            <input name="email" type="email" required className="mt-1 w-full rounded border border-[var(--line)] px-3 py-2" />
          </label>
          <label className="block text-sm">
            Password
            <input name="password" type="password" required minLength={8} className="mt-1 w-full rounded border border-[var(--line)] px-3 py-2" />
          </label>
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          <button className="w-full rounded bg-[var(--accent)] px-3 py-2 text-white">
            {mode === "login" ? "Log in" : "Register"}
          </button>
        </form>
        <button type="button" className="mt-3 text-sm underline" onClick={() => setMode(mode === "login" ? "register" : "login")}>
          {mode === "login" ? "Need an account?" : "Already registered?"}
        </button>
      </div>
    </AppShell>
  );
}
