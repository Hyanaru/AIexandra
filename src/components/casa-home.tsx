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
  tailscaleUrl?: string;
  telegram: "direct" | "openclaw" | "off";
  googleConnected?: boolean;
  googleEmail?: string;
  agenda: { alarms: Alarm[]; events: EventItem[]; fired: Alarm[] };
};

const examples = [
  "sveglia alle 7:30",
  "aggiungi evento dentista domani alle 15:30",
  "cosa ho oggi",
  "manda un whatsapp a +393331234567 dicendo arrivo tra dieci minuti",
];

export function AlexandraHome() {
  const [status, setStatus] = useState<Status | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState<"chat" | "agenda">("chat");
  const [alarmBanner, setAlarmBanner] = useState("");
  const seenFired = useRef(new Set<string>());
  const scroller = useRef<HTMLDivElement>(null);
  const alarmStop = useRef<(() => void) | null>(null);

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
    if (fresh) setAlarmBanner(`${fresh.label} · ${clock(fresh.at)}`);
  }

  useEffect(() => {
    if (!alarmBanner) {
      alarmStop.current?.();
      alarmStop.current = null;
      return;
    }
    alarmStop.current?.();
    const stop = startAlarm();
    alarmStop.current = stop;
    return () => {
      stop();
      if (alarmStop.current === stop) alarmStop.current = null;
    };
  }, [alarmBanner]);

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
  const nextAlarm = agenda?.alarms[0];
  const nextEvent = agenda?.events[0];
  const telegramLabel =
    status?.telegram === "direct" ? "Telegram diretto" : status?.telegram === "openclaw" ? "Telegram via OpenClaw" : "Telegram spento";

  return (
    <main className="mx-auto flex h-dvh max-w-6xl flex-col overflow-hidden px-4 md:px-6">
      <header className="glass mt-4 flex items-center justify-between gap-4 rounded-[28px] px-5 py-4">
        <div>
          <p className="text-[11px] tracking-[0.28em] text-[var(--ink-soft)]">A.I.EXANDRA</p>
          <h1 className="font-[family-name:var(--font-display)] text-3xl leading-none">Dashboard</h1>
        </div>
        <p className={`rounded-full px-3 py-1 text-xs ${status?.ollama ? "bg-[var(--ink)] text-[var(--cream)]" : "bg-[var(--orchid)] text-[var(--ink)]"}`}>
          {status?.ollama ? (status.pulled ? status.model : `${status.model} da scaricare`) : "Ollama spento"}
        </p>
      </header>

      <section className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Modello" value="Qwen 2.5 3B" />
        <Stat label="Prossima sveglia" value={nextAlarm ? clock(nextAlarm.at) : "Nessuna"} />
        <Stat label="Prossimo evento" value={nextEvent ? nextEvent.title : "Nessuno"} />
        <Stat label="Canale" value={telegramLabel} />
      </section>

      {alarmBanner ? (
        <div className="glass mt-3 flex items-center justify-between gap-3 rounded-2xl px-4 py-3">
          <p className="text-sm">Sveglia: {alarmBanner}</p>
          <Button variant="ghost" size="sm" onClick={() => setAlarmBanner("")}>
            Chiudi
          </Button>
        </div>
      ) : null}

      <div className="mt-3 flex gap-2 md:hidden">
        <Button variant={panel === "chat" ? "default" : "ghost"} onClick={() => setPanel("chat")}>
          Chat
        </Button>
        <Button variant={panel === "agenda" ? "default" : "ghost"} onClick={() => setPanel("agenda")}>
          Agenda
        </Button>
      </div>

      <div className="mt-3 grid min-h-0 flex-1 gap-3 pb-4 md:grid-cols-[320px_1fr]">
        <section className={`${panel === "agenda" ? "block" : "hidden"} min-h-0 overflow-y-auto md:block`}>
          <Agenda
            alarms={agenda?.alarms || []}
            events={agenda?.events || []}
            addresses={status?.addresses || []}
            tailscaleUrl={status?.tailscaleUrl || ""}
            telegramLabel={telegramLabel}
            googleConnected={Boolean(status?.googleConnected)}
            googleEmail={status?.googleEmail || "tuo@gmail.com"}
            onRemove={remove}
          />
        </section>

        <section className={`glass ${panel === "chat" ? "flex" : "hidden"} min-h-0 flex-1 flex-col rounded-[28px] p-3 md:flex md:p-4`}>
          <div ref={scroller} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
            {messages.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[var(--line)] px-5 py-8">
                <p className="font-[family-name:var(--font-display)] text-2xl">Scrivi come parleresti.</p>
                <p className="mt-2 max-w-md text-sm text-[var(--ink-soft)]">
                  Le sveglie e il calendario vengono eseguiti subito. Le altre frasi vanno a Qwen 2.5 3B, sul tuo PC.
                </p>
                <div className="mt-5 flex flex-col gap-2">
                  {examples.map((example) => (
                    <button
                      key={example}
                      type="button"
                      className="rounded-2xl border border-[var(--line)] bg-white/35 px-3 py-2 text-left text-sm text-[var(--ink-soft)] hover:text-[var(--ink)]"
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
                      ? "ml-auto bg-[var(--orchid)] text-[var(--ink)]"
                      : "glass mr-auto"
                  }`}
                >
                  {message.text}
                </p>
              ))
            )}
            {pending ? <p className="text-sm text-[var(--ink-soft)]">Sto rispondendo…</p> : null}
          </div>

          {error ? <p className="py-2 text-sm text-[var(--alarm)]">{error}</p> : null}

          <form onSubmit={onSubmit} className="mt-3 flex shrink-0 items-end gap-2 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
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

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <article className="glass rounded-3xl px-4 py-3">
      <p className="text-[11px] tracking-[0.16em] text-[var(--ink-soft)]">{label.toUpperCase()}</p>
      <p className="mt-1 truncate font-[family-name:var(--font-display)] text-xl leading-tight">{value}</p>
    </article>
  );
}

function Agenda({
  alarms,
  events,
  addresses,
  tailscaleUrl,
  telegramLabel,
  googleConnected,
  googleEmail,
  onRemove,
}: {
  alarms: Alarm[];
  events: EventItem[];
  addresses: string[];
  tailscaleUrl: string;
  telegramLabel: string;
  googleConnected: boolean;
  googleEmail: string;
  onRemove: (kind: "alarm" | "event", id: string) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <article className="glass rounded-[28px] p-4">
        <div className="mb-3 flex items-center gap-2 text-xs tracking-[0.16em] text-[var(--ink-soft)]">
          <Bell size={14} /> SVEGLIE
        </div>
        {alarms.length === 0 ? (
          <p className="text-sm text-[var(--ink-soft)]">Nessuna sveglia. Il portatile deve restare acceso.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {alarms.map((alarm) => (
              <li key={alarm.id} className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-[family-name:var(--font-display)] text-2xl tabular-nums">{clock(alarm.at)}</p>
                  <p className="text-sm text-[var(--ink-soft)]">{day(alarm.at)} · {alarm.label}</p>
                </div>
                <Button variant="danger" size="sm" onClick={() => onRemove("alarm", alarm.id)}>
                  Togli
                </Button>
              </li>
            ))}
          </ul>
        )}
      </article>

      <article className="glass mt-3 rounded-[28px] p-4">
        <div className="mb-3 flex items-center gap-2 text-xs tracking-[0.16em] text-[var(--ink-soft)]">
          <CalendarDays size={14} /> CALENDARIO
        </div>
        <p className="mb-3 text-sm text-[var(--ink-soft)]">
          {googleConnected ? `Collegato a ${googleEmail}` : `${googleEmail} non è ancora collegato.`}
        </p>
        {googleConnected ? null : (
          <Button asChild size="sm" className="mb-3">
            <a href="/api/google/start">Collega Google Calendar</a>
          </Button>
        )}
        {events.length === 0 ? (
          <p className="text-sm text-[var(--ink-soft)]">Nessun evento in arrivo.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {events.map((event) => (
              <li key={event.id} className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm">{event.title}</p>
                  <p className="text-sm text-[var(--ink-soft)]">{day(event.at)} · {clock(event.at)}</p>
                </div>
                <Button variant="danger" size="sm" onClick={() => onRemove("event", event.id)}>
                  Togli
                </Button>
              </li>
            ))}
          </ul>
        )}
      </article>

      <article className="glass mt-3 rounded-[28px] p-4 text-sm text-[var(--ink-soft)]">
        <p>{telegramLabel}</p>
        <p className="mt-2">Nel browser, sul PC e sul telefono:</p>
        <p className="mt-1 text-[var(--ink)]">http://aiexandra.it</p>
        <p className="mt-2">Con l’app Tailscale accesa, anche fuori casa, apri lo stesso indirizzo.</p>
        <p className="mt-2">Senza Tailscale, nel Wi-Fi di casa imposta il DNS su {dnsHost(addresses)}.</p>
        {tailscaleUrl ? null : (
          <p className="mt-2">Tailscale è spento. Accedi dal portatile, poi installa l’app sul telefono con lo stesso account.</p>
        )}
        <p className="mt-2">Indirizzo numerico, se il nome non risponde:</p>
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

function dnsHost(addresses: string[]) {
  const hosts = addresses.map((address) => address.replace(/^https?:\/\//, "").replace(/:\d+$/, ""));
  return hosts.find((host) => host.startsWith("192.168.")) || hosts.find((host) => !host.startsWith("169.254.")) || hosts[0] || "l'indirizzo Wi-Fi del PC";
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

function startAlarm() {
  const context = new AudioContext();
  void context.resume();
  let stopped = false;

  const pulse = (frequency: number, when: number) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "square";
    oscillator.frequency.value = frequency;
    oscillator.connect(gain);
    gain.connect(context.destination);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(0.55, when + 0.015);
    gain.gain.setValueAtTime(0.55, when + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.22);
    oscillator.start(when);
    oscillator.stop(when + 0.24);
  };

  const ring = () => {
    if (stopped || context.state === "closed") return;
    const now = context.currentTime;
    pulse(880, now);
    pulse(1175, now + 0.28);
    pulse(880, now + 0.56);
  };

  ring();
  const timer = window.setInterval(ring, 1400);
  return () => {
    stopped = true;
    window.clearInterval(timer);
    void context.close();
  };
}
