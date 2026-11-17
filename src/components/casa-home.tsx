"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { Bell, CalendarDays, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type Message = { id: string; role: "user" | "assistant"; text: string; at: string };
type Alarm = { id: string; label: string; at: string; status: string; firedAt?: string | null };
type EventItem = { id: string; title: string; at: string; status: string };
type Status = {
  ollama: boolean;
  model: string;
  pulled: boolean;
  addresses: string[];
  telegram: "direct" | "openclaw" | "off";
  agenda: { alarms: Alarm[]; events: EventItem[]; fired: Alarm[] };
};

const examples = [
  "sveglia alle 7:30",
  "aggiungi evento dentista domani alle 15:30",
  "cosa ho oggi",
  "manda un whatsapp a +393331234567 dicendo arrivo tra dieci minuti",
];

export function CasaHome() {
  const [status, setStatus] = useState<Status | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState<"chat" | "agenda">("chat");
  const [alarmBanner, setAlarmBanner] = useState("");
  const seenFired = useRef(new Set<string>());
  const scroller = useRef<HTMLDivElement>(null);

  async function refresh() {
    const [statusResponse, messageResponse] = await Promise.all([
      fetch("/api/status"),
      fetch("/api/messages"),
    ]);
    if (statusResponse.status === 401 || messageResponse.status === 401) {
      window.location.href = "/accedi";
      return;
    }
    if (!statusResponse.ok) throw new Error("Stato non disponibile.");
    const nextStatus = (await statusResponse.json()) as Status;
    const nextMessages = (await messageResponse.json()) as { messages: Message[] };
    setStatus(nextStatus);
    setMessages(nextMessages.messages || []);
    const fresh = (nextStatus.agenda.fired || []).find((alarm) => {
      if (!alarm.firedAt || seenFired.current.has(alarm.id)) return false;
      return Date.now() - new Date(alarm.firedAt).getTime() < 2 * 60_000;
    });
    for (const alarm of nextStatus.agenda.fired || []) seenFired.current.add(alarm.id);
    if (fresh) {
      setAlarmBanner(`${fresh.label} · ${clock(fresh.at)}`);
      beep();
    }
  }

  useEffect(() => {
    refresh().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Errore di rete."));
    const timer = window.setInterval(() => {
      refresh().catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages, pending]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || pending) return;
    setDraft("");
    setPending(true);
    setError("");
    setMessages((current) => [
      ...current,
      { id: `local-${Date.now()}`, role: "user", text: message, at: new Date().toISOString() },
    ]);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const payload = (await response.json()) as { reply?: string; error?: string };
      if (!response.ok) throw new Error(payload.error || "Invio non riuscito.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Invio non riuscito.");
    } finally {
      setPending(false);
    }
  }

  async function remove(kind: "alarm" | "event", id: string) {
    await fetch(`/api/agenda?kind=${kind}&id=${id}`, { method: "DELETE" });
    await refresh();
  }

  const agenda = status?.agenda;
  const telegramLabel =
    status?.telegram === "direct" ? "Telegram diretto" : status?.telegram === "openclaw" ? "Telegram via OpenClaw" : "Telegram spento";

  return (
    <main className="mx-auto flex h-dvh max-w-6xl flex-col overflow-hidden px-4 md:px-6">
      <header className="flex items-end justify-between gap-4 py-5">
        <div>
          <p className="text-xs tracking-[0.22em] text-[var(--muted)]">CASA</p>
          <h1 className="font-[family-name:var(--font-display)] text-3xl leading-none text-[var(--ink)]">
            Qwen sul portatile
          </h1>
        </div>
        <p className={`text-xs ${status?.ollama ? "text-[var(--ok)]" : "text-[var(--alarm)]"}`}>
          {status?.ollama ? (status.pulled ? status.model : `${status.model} non scaricato`) : "Ollama spento"}
        </p>
      </header>

      {alarmBanner ? (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-[var(--alarm)] px-4 py-3">
          <p className="text-sm">Sveglia: {alarmBanner}</p>
          <Button variant="ghost" size="sm" onClick={() => setAlarmBanner("")}>
            Chiudi
          </Button>
        </div>
      ) : null}

      <div className="mb-4 flex gap-2 md:hidden">
        <Button variant={panel === "chat" ? "default" : "ghost"} onClick={() => setPanel("chat")}>
          Chat
        </Button>
        <Button variant={panel === "agenda" ? "default" : "ghost"} onClick={() => setPanel("agenda")}>
          Agenda
        </Button>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[320px_1fr]">
        <section className={`${panel === "agenda" ? "block" : "hidden"} min-h-0 overflow-y-auto md:block`}>
          <Agenda
            alarms={agenda?.alarms || []}
            events={agenda?.events || []}
            addresses={status?.addresses || []}
            telegramLabel={telegramLabel}
            onRemove={remove}
          />
        </section>

        <section className={`${panel === "chat" ? "flex" : "hidden"} min-h-0 flex-1 flex-col md:flex`}>
          <div ref={scroller} className="flex min-h-[52dvh] flex-1 flex-col gap-3 overflow-y-auto pr-1 md:min-h-0">
            {messages.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[var(--line)] px-5 py-8">
                <p className="font-[family-name:var(--font-display)] text-2xl">Scrivi come parleresti.</p>
                <p className="mt-2 max-w-md text-sm text-[var(--muted)]">
                  Le sveglie e il calendario vengono eseguiti subito. Le altre frasi vanno a Qwen 2.5 3B, sul tuo PC.
                </p>
                <div className="mt-5 flex flex-col gap-2">
                  {examples.map((example) => (
                    <button
                      key={example}
                      type="button"
                      className="rounded-2xl border border-[var(--line)] px-3 py-2 text-left text-sm text-[var(--muted)] hover:text-[var(--ink)]"
                      onClick={() => setDraft(example)}
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <p
                  key={message.id}
                  className={`max-w-[40rem] whitespace-pre-wrap rounded-3xl px-4 py-3 text-sm leading-relaxed ${
                    message.role === "user"
                      ? "ml-auto bg-[var(--accent)] text-[var(--accent-ink)]"
                      : "mr-auto border border-[var(--line)] bg-[var(--surface)]"
                  }`}
                >
                  {message.text}
                </p>
              ))
            )}
            {pending ? <p className="text-sm text-[var(--muted)]">Sto rispondendo…</p> : null}
          </div>

          {error ? <p className="py-2 text-sm text-[var(--alarm)]">{error}</p> : null}

          <form onSubmit={onSubmit} className="mt-3 flex shrink-0 items-end gap-2 bg-[var(--bg)] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Textarea
              value={draft}
              rows={1}
              placeholder="Messaggio"
              aria-label="Messaggio"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <Button type="submit" size="icon" disabled={pending || !draft.trim()} aria-label="Invia">
              <Send size={16} />
            </Button>
          </form>
        </section>
      </div>
    </main>
  );
}

function Agenda({
  alarms,
  events,
  addresses,
  telegramLabel,
  onRemove,
}: {
  alarms: Alarm[];
  events: EventItem[];
  addresses: string[];
  telegramLabel: string;
  onRemove: (kind: "alarm" | "event", id: string) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <article className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
        <div className="mb-3 flex items-center gap-2 text-xs tracking-[0.16em] text-[var(--muted)]">
          <Bell size={14} /> SVEGLIE
        </div>
        {alarms.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Nessuna sveglia. Il portatile deve restare acceso.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {alarms.map((alarm) => (
              <li key={alarm.id} className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-[family-name:var(--font-display)] text-2xl tabular-nums">{clock(alarm.at)}</p>
                  <p className="text-sm text-[var(--muted)]">{day(alarm.at)} · {alarm.label}</p>
                </div>
                <Button variant="danger" size="sm" onClick={() => onRemove("alarm", alarm.id)}>
                  Togli
                </Button>
              </li>
            ))}
          </ul>
        )}
      </article>

      <article className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
        <div className="mb-3 flex items-center gap-2 text-xs tracking-[0.16em] text-[var(--muted)]">
          <CalendarDays size={14} /> CALENDARIO
        </div>
        {events.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Nessun evento in arrivo.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {events.map((event) => (
              <li key={event.id} className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm">{event.title}</p>
                  <p className="text-sm text-[var(--muted)]">{day(event.at)} · {clock(event.at)}</p>
                </div>
                <Button variant="danger" size="sm" onClick={() => onRemove("event", event.id)}>
                  Togli
                </Button>
              </li>
            ))}
          </ul>
        )}
      </article>

      <article className="rounded-3xl border border-[var(--line)] p-4 text-sm text-[var(--muted)]">
        <p>{telegramLabel}</p>
        <p className="mt-2">Dal telefono, stessa rete Wi-Fi:</p>
        {addresses.length === 0 ? (
          <p className="mt-1 text-[var(--ink)]">Apri questa pagina dall’indirizzo del portatile, porta 47821.</p>
        ) : (
          <ul className="mt-1">
            {addresses.map((address) => (
              <li key={address} className="text-[var(--ink)]">
                {address}
              </li>
            ))}
          </ul>
        )}
      </article>
    </div>
  );
}

function clock(iso: string) {
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function day(iso: string) {
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(iso));
}

function beep() {
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = 880;
  oscillator.connect(gain);
  gain.connect(context.destination);
  gain.gain.setValueAtTime(0.0001, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.08, context.currentTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.6);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.62);
}
