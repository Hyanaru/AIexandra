"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function LoginForm({ missingToken }: { missingToken: boolean }) {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    setPending(false);
    if (!response.ok) {
      setError(payload.error || "Accesso non riuscito.");
      return;
    }
    window.location.href = "/";
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md items-center px-5">
      <section className="glass w-full rounded-[28px] px-6 py-8">
        <p className="text-[11px] tracking-[0.28em] text-[var(--ink-soft)]">A.I.EXANDRA</p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl leading-none">Entra dal telefono</h1>
        <p className="mt-4 text-sm leading-relaxed text-[var(--ink-soft)]">
          Il codice è APP_TOKEN nel file .env del portatile. Senza quel codice la dashboard non apre sveglie né messaggi.
        </p>
        {missingToken ? (
          <p className="mt-4 text-sm text-[var(--alarm)]">
            Manca APP_TOKEN. Sul portatile esegui scripts\avvia.ps1: lo crea e lo stampa.
          </p>
        ) : (
          <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-3">
            <Input
              type="password"
              autoComplete="current-password"
              aria-label="Codice di accesso"
              placeholder="Codice di accesso"
              value={token}
              onChange={(event) => setToken(event.target.value)}
            />
            {error ? <p className="text-sm text-[var(--alarm)]">{error}</p> : null}
            <Button type="submit" disabled={pending || !token}>
              {pending ? "Controllo…" : "Apri la dashboard"}
            </Button>
          </form>
        )}
      </section>
    </main>
  );
}
