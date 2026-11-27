import { formatClock, formatWhen, zonedParts } from "./time.mjs";

export function createActions(store, timeZone) {
  return {
    async addAlarm({ at, label }) {
      const alarm = {
        id: crypto.randomUUID(),
        label: label || "Sveglia",
        at,
        status: "pending",
        createdAt: new Date().toISOString(),
        firedAt: null,
      };
      await store.update((data) => {
        data.alarms.push(alarm);
      });
      return {
        alarm,
        reply: `Sveglia impostata per ${formatWhen(new Date(at), timeZone)}. ${alarm.label}.`,
      };
    },

    async linkGoogle(kind, id, googleEventId) {
      await store.update((data) => {
        const list = kind === "alarm" ? data.alarms : data.events;
        const found = list.find((item) => item.id === id);
        if (found) found.googleEventId = googleEventId;
      });
    },

    async listAlarms() {
      const pending = store
        .read()
        .alarms.filter((alarm) => alarm.status === "pending")
        .sort((a, b) => a.at.localeCompare(b.at));
      if (pending.length === 0) return { reply: "Non hai sveglie attive." };
      const lines = pending.map(
        (alarm) => `${formatWhen(new Date(alarm.at), timeZone)} — ${alarm.label}`,
      );
      return { reply: `Sveglie attive:\n${lines.join("\n")}` };
    },

    async cancelById(kind, id) {
      let removed = null;
      await store.update((data) => {
        const list = kind === "alarm" ? data.alarms : data.events;
        const found = list.find((item) => item.id === id && item.status !== "cancelled");
        if (found) {
          found.status = "cancelled";
          removed = found;
        }
      });
      return {
        reply: removed ? "Voce tolta." : "Non trovo quella voce.",
        googleEventId: removed?.googleEventId || "",
      };
    },

    async cancelAlarm(query) {
      const needle = query.toLowerCase();
      let removed = null;
      await store.update((data) => {
        const found = data.alarms.find(
          (alarm) =>
            alarm.status === "pending" &&
            (alarm.label.toLowerCase().includes(needle) ||
              formatClock(new Date(alarm.at), timeZone).includes(query) ||
              formatWhen(new Date(alarm.at), timeZone).toLowerCase().includes(needle)),
        );
        if (found) {
          found.status = "cancelled";
          removed = found;
        }
      });
      if (!removed) return { reply: `Non trovo una sveglia che corrisponda a «${query}».`, googleEventId: "" };
      return {
        reply: `Ho cancellato la sveglia delle ${formatClock(new Date(removed.at), timeZone)} (${removed.label}).`,
        googleEventId: removed.googleEventId || "",
      };
    },

    async addEvent({ at, title, guests = [] }) {
      const event = {
        id: crypto.randomUUID(),
        title,
        at,
        guests,
        status: "scheduled",
        createdAt: new Date().toISOString(),
      };
      await store.update((data) => {
        data.events.push(event);
      });
      return {
        event,
        reply: `Evento «${title}» messo in calendario per ${formatWhen(new Date(at), timeZone)}.`,
      };
    },

    async listEvents(scope, now = new Date()) {
      const events = store
        .read()
        .events.filter((event) => event.status === "scheduled")
        .filter((event) => inScope(event.at, scope, now, timeZone))
        .sort((a, b) => a.at.localeCompare(b.at));
      if (events.length === 0) return { reply: emptyEvents(scope) };
      const lines = events.map(
        (event) => `${formatWhen(new Date(event.at), timeZone)} — ${event.title}`,
      );
      return { reply: `${heading(scope)}\n${lines.join("\n")}` };
    },

    async cancelEvent(query) {
      const needle = query.toLowerCase();
      let removed = null;
      await store.update((data) => {
        const found = data.events.find(
          (event) => event.status === "scheduled" && event.title.toLowerCase().includes(needle),
        );
        if (found) {
          found.status = "cancelled";
          removed = found;
        }
      });
      if (!removed) return { reply: `Non trovo un evento che corrisponda a «${query}».`, googleEventId: "" };
      return {
        reply: `Ho tolto dal calendario «${removed.title}».`,
        googleEventId: removed.googleEventId || "",
      };
    },

    async takeDue(now = new Date()) {
      const due = [];
      await store.update((data) => {
        for (const alarm of data.alarms) {
          if (alarm.status === "pending" && new Date(alarm.at).getTime() <= now.getTime()) {
            alarm.status = "fired";
            alarm.firedAt = now.toISOString();
            due.push({ ...alarm });
          }
        }
      });
      return due;
    },

    agenda(now = new Date()) {
      const data = store.read();
      return {
        alarms: data.alarms
          .filter((alarm) => alarm.status === "pending")
          .sort((a, b) => a.at.localeCompare(b.at)),
        events: data.events
          .filter((event) => event.status === "scheduled" && new Date(event.at).getTime() >= startOfDay(now, timeZone).getTime())
          .sort((a, b) => a.at.localeCompare(b.at)),
        fired: data.alarms
          .filter((alarm) => alarm.status === "fired")
          .sort((a, b) => b.firedAt.localeCompare(a.firedAt))
          .slice(0, 5),
      };
    },

    ics(now = new Date()) {
      const events = store
        .read()
        .events.filter((event) => event.status === "scheduled");
      const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//A.I.exandra//Qwen//IT",
        "CALSCALE:GREGORIAN",
        "X-WR-CALNAME:A.I.exandra",
        "X-WR-TIMEZONE:Europe/Rome",
      ];
      for (const event of events) {
        const stamp = icsStamp(new Date(event.createdAt || now));
        const start = icsStamp(new Date(event.at));
        lines.push(
          "BEGIN:VEVENT",
          `UID:${event.id}@aiexandra`,
          `DTSTAMP:${stamp}`,
          `DTSTART:${start}`,
          `SUMMARY:${escapeIcs(event.title)}`,
          "END:VEVENT",
        );
      }
      lines.push("END:VCALENDAR");
      return lines.join("\r\n");
    },
  };
}

function inScope(iso, scope, now, timeZone) {
  const at = new Date(iso).getTime();
  if (scope === "upcoming") return at >= now.getTime() - 60_000;
  const start = startOfDay(shift(now, scope, timeZone), timeZone).getTime();
  const end = start + 86_400_000;
  return at >= start && at < end;
}

function shift(now, scope, timeZone) {
  if (scope === "tomorrow") return new Date(startOfDay(now, timeZone).getTime() + 86_400_000);
  if (scope === "day-after") return new Date(startOfDay(now, timeZone).getTime() + 2 * 86_400_000);
  return now;
}

function startOfDay(date, timeZone) {
  const parts = zonedParts(date, timeZone);
  return zonedToStart(parts, timeZone);
}

function zonedToStart(parts, timeZone) {
  const utcGuess = Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const seen = Object.fromEntries(
    fmt
      .formatToParts(new Date(utcGuess))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  const seenUtc = Date.UTC(
    Number(seen.year),
    Number(seen.month) - 1,
    Number(seen.day),
    Number(seen.hour) % 24,
    Number(seen.minute),
    Number(seen.second),
  );
  return new Date(utcGuess - (seenUtc - utcGuess));
}

function heading(scope) {
  if (scope === "today") return "Oggi in calendario:";
  if (scope === "tomorrow") return "Domani in calendario:";
  if (scope === "day-after") return "Dopodomani in calendario:";
  return "Prossimi eventi:";
}

function emptyEvents(scope) {
  if (scope === "today") return "Oggi non hai eventi.";
  if (scope === "tomorrow") return "Domani non hai eventi.";
  return "Non hai eventi in programma.";
}

function icsStamp(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcs(value) {
  return String(value).replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
}
