import path from "node:path";
import { deleteGoogleEvent, insertGoogleEvent, listUpcoming } from "./google.mjs";
import { askOllama } from "./ollama.mjs";
import { parseFollowUp, parseIntent } from "./intents.mjs";
import { cleanTarget, sendOpenClaw, sendTelegramDirect } from "./notify.mjs";
import { formatWhen, zonedParts, zonedToDate } from "./time.mjs";
import { listNoteFiles, memoryContext, readNote, saveNote, vaultRoot } from "./obsidian.mjs";
import { chooseVideo, openBrowser, pauseYoutube, resumeYoutube, searchYoutube, watchUrl } from "./youtube.mjs";

export function createRouter({ store, actions, timeZone, env = process.env }) {
  return {
    async handle(text) {
      const now = new Date();
      let intent = parseIntent(text, now, timeZone);
      if (intent.type === "chat") {
        const history = store.read().messages;
        const previousAssistant = [...history].reverse().find((message) => message.role === "assistant");
        const previousUser = [...history].reverse().find((message) => message.role === "user");
        const follow = parseFollowUp(text, previousAssistant?.text || "", previousUser?.text || "", now, timeZone);
        if (follow) intent = follow;
      }
      if ((intent.type === "add_alarm" || intent.type === "add_event") && new Date(intent.at).getTime() <= now.getTime()) {
        const reply = "Quell'orario è già passato. Dimmi un'ora più avanti.";
        await remember(store, text, reply);
        return { reply, kind: "clarify" };
      }
      const result = await runIntent(intent, { actions, env, timeZone, store });
      if (intent.type === "chat") {
        const history = store.read().messages.filter((message) => message.role === "user" || message.role === "assistant");
        try {
          const memory = await memoryContext(env);
          const answer = await askOllama(text, history, agendaSummary(actions, timeZone), memory, env);
          await remember(store, text, answer);
          return { reply: answer, kind: "chat" };
        } catch (error) {
          const reply = error instanceof Error ? error.message : "Ollama non disponibile.";
          await remember(store, text, reply);
          return { reply, kind: "error" };
        }
      }
      await remember(store, text, result.reply);
      return result;
    },
  };
}

async function runIntent(intent, { actions, env, timeZone, store }) {
  switch (intent.type) {
    case "add_alarm": {
      const saved = await actions.addAlarm(intent);
      const copied = await copyToGoogle(actions, env, timeZone, {
        kind: "alarm",
        id: saved.alarm.id,
        title: saved.alarm.label,
        at: saved.alarm.at,
      });
      return { reply: saved.reply + copied, kind: "alarm" };
    }
    case "list_alarms":
      return { ...(await actions.listAlarms()), kind: "alarm" };
    case "cancel_alarm": {
      const saved = await actions.cancelAlarm(intent.query);
      if (saved.googleEventId) await deleteGoogleEvent(env, saved.googleEventId);
      return { reply: saved.reply, kind: "alarm" };
    }
    case "add_event": {
      const saved = await actions.addEvent(intent);
      const guests = saved.event.guests || [];
      const copied = await copyToGoogle(actions, env, timeZone, {
        kind: "event",
        id: saved.event.id,
        title: saved.event.title,
        at: saved.event.at,
        attendees: guests,
        durationMinutes: /serata/.test(saved.event.title) ? 180 : guests.length ? 120 : 30,
      });
      return { reply: saved.reply + copied, kind: "event" };
    }
    case "list_events": {
      const saved = await actions.listEvents(intent.scope);
      const remote = await listUpcoming(env, scopeWindow(intent.scope, new Date(), timeZone));
      const known = new Set(
        store
          .read()
          .events.filter((event) => event.googleEventId)
          .map((event) => event.googleEventId),
      );
      const extra = remote.filter((event) => !known.has(event.id));
      return { reply: mergeEventReply(saved.reply, extra, timeZone), kind: "event" };
    }
    case "cancel_event": {
      const saved = await actions.cancelEvent(intent.query);
      if (saved.googleEventId) await deleteGoogleEvent(env, saved.googleEventId);
      return { reply: saved.reply, kind: "event" };
    }
    case "need_time":
      return {
        kind: "clarify",
        reply:
          intent.kind === "alarm"
            ? "A che ora? Per esempio: sveglia alle 7:30, oppure sveglia tra 15 minuti."
            : intent.guests?.length
              ? `A che ora è l'evento? Poi mando l'invito a ${intent.guests.join(", ")}.`
              : "A che ora è l'evento? Per esempio: aggiungi evento dentista domani alle 15:30.",
      };
    case "need_title":
      return {
        kind: "clarify",
        reply: "Come si chiama l'evento? Per esempio: aggiungi evento dentista domani alle 15:30.",
      };
    case "need_message":
      return {
        kind: "clarify",
        reply:
          intent.channel === "whatsapp"
            ? "Scrivi il numero e il testo. Per esempio: manda un whatsapp a +393331234567 dicendo arrivo tra dieci minuti."
            : "Scrivi il destinatario e il testo. Per esempio: scrivi su telegram a @marco: porto il pane.",
      };
    case "need_track":
      return {
        kind: "clarify",
        reply: "Che brano metto? Per esempio: riproduci papercut.",
      };
    case "need_note":
      return {
        kind: "clarify",
        reply: "Che nota scrivo? Per esempio: scrivi una nota Spesa: latte e pane. Oppure: ricorda che domani porto il pane.",
      };
    case "save_note":
      return saveVaultNote(intent, timeZone, env);
    case "list_notes":
      return listVaultNotes(env);
    case "read_note":
      return readVaultNote(intent.title, env);
    case "pause_media":
      return pauseVideo();
    case "resume_media":
      return resumeVideo();
    case "play":
      return playTrack(intent);
    case "send":
      return sendMessage(intent, env);
    default:
      return { reply: "", kind: "chat" };
  }
}

async function saveVaultNote(intent, timeZone, env) {
  try {
    const file = await saveNote({ title: intent.title, body: intent.body, timeZone, env });
    return { kind: "note", reply: `L'ho scritto nel vault Obsidian: ${file}` };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "non sono riuscito a scrivere la nota.";
    return { kind: "note", reply: `Non ho scritto la nota. ${detail}` };
  }
}

async function listVaultNotes(env) {
  const files = await listNoteFiles(env);
  if (files.length === 0) return { kind: "note", reply: "Nel vault non ho ancora note." };
  const root = vaultRoot(env);
  const lines = files.slice(0, 12).map((file) => path.relative(root, file));
  return { kind: "note", reply: `Note nel vault:\n${lines.join("\n")}` };
}

async function readVaultNote(title, env) {
  const text = await readNote(title, env);
  if (!text) return { kind: "note", reply: `Non trovo la nota «${title}».` };
  const excerpt = text.trim().slice(0, 1200);
  return { kind: "note", reply: excerpt };
}

async function resumeVideo() {
  const result = await resumeYoutube();
  if (result === "resumed") return { kind: "play", reply: "Ho fatto ripartire YouTube." };
  if (result === "already") return { kind: "play", reply: "YouTube è già in riproduzione." };
  if (result === "idle") return { kind: "play", reply: "Su YouTube non c'è niente da far ripartire." };
  return { kind: "play", reply: "Non riesco a far ripartire YouTube." };
}

async function pauseVideo() {
  const result = await pauseYoutube();
  if (result === "paused") return { kind: "play", reply: "Ho messo in pausa YouTube." };
  if (result === "already") return { kind: "play", reply: "YouTube è già in pausa." };
  if (result === "idle") return { kind: "play", reply: "Su YouTube non c'è niente in riproduzione." };
  return { kind: "play", reply: "Non riesco a fermare YouTube." };
}

async function playTrack(intent) {
  let results;
  try {
    results = await searchYoutube(intent.query);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "YouTube non ha risposto.";
    return { kind: "play", reply: `Non riesco a leggere YouTube. ${detail}` };
  }
  if (Number.isInteger(intent.pick)) {
    const video = results[intent.pick];
    if (!video) {
      return { kind: "clarify", reply: "Non trovo quella scelta. Dimmi 1, 2 o 3, oppure un titolo più chiaro." };
    }
    return openVideo(video);
  }
  const choice = chooseVideo(intent.query, results);
  if (choice.action === "none") {
    return { kind: "play", reply: `Su YouTube non ho trovato nulla per «${intent.query}».` };
  }
  if (choice.action === "ask") {
    const lines = choice.options.map((video, index) => `${index + 1}. ${video.title}`);
    return { kind: "clarify", reply: `Quale video apro?\n${lines.join("\n")}` };
  }
  return openVideo(choice.video);
}

async function openVideo(video) {
  const opened = await openBrowser(watchUrl(video.id));
  if (!opened) return { kind: "play", reply: "Ho trovato il video, ma Brave non si è aperto." };
  if (opened === "reused") {
    return {
      kind: "play",
      reply: `Metto ${video.title} nella finestra di Brave già aperta, così il video di prima si ferma. Brave resta minimizzato.`,
    };
  }
  return { kind: "play", reply: `Apro ${video.title} su Brave, minimizzato.` };
}

async function sendMessage(intent, env) {
  const target = cleanTarget(intent.channel, intent.target);
  if (!target) {
    return {
      kind: "send",
      reply:
        intent.channel === "whatsapp"
          ? "Per WhatsApp serve il numero con il prefisso internazionale, per esempio +393331234567."
          : "Per Telegram serve @nomeutente oppure l'id numerico della chat.",
    };
  }
  const transport = env.TELEGRAM_TRANSPORT || "direct";
  if (intent.channel === "telegram" && transport === "direct") {
    const allowed = (env.TELEGRAM_ALLOWED_USER_IDS || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (allowed.length && !allowed.includes(target) && !target.startsWith("@")) {
      return {
        kind: "send",
        reply: "In modalità diretta il bot Telegram scrive solo alle chat elencate in TELEGRAM_ALLOWED_USER_IDS.",
      };
    }
    const sent = await sendTelegramDirect(target, intent.message, env);
    return {
      kind: "send",
      reply: sent.ok
        ? `Messaggio Telegram inviato a ${target}.`
        : `Telegram non ha inviato il messaggio. ${sent.detail}`,
    };
  }
  const sent = await sendOpenClaw(intent.channel, target, intent.message, env);
  const name = intent.channel === "whatsapp" ? "WhatsApp" : "Telegram";
  return {
    kind: "send",
    reply: sent.ok
      ? `Messaggio ${name} inviato a ${target}.`
      : `Non sono riuscito a inviare su ${name}. ${sent.detail}`,
  };
}

async function remember(store, userText, reply) {
  await store.addMessage("user", userText);
  await store.addMessage("assistant", reply);
}

async function copyToGoogle(actions, env, timeZone, item) {
  const guests = item.attendees || [];
  const copied = await insertGoogleEvent(env, {
    title: item.kind === "alarm" ? `Sveglia: ${item.title}` : item.title,
    at: item.at,
    timeZone,
    reminder: item.kind === "alarm",
    attendees: guests,
    durationMinutes: item.durationMinutes,
  });
  if (copied.skipped) {
    return guests.length
      ? " L'evento è solo sul portatile: Google Calendar non è collegato, quindi la mail non è partita."
      : "";
  }
  if (!copied.ok) {
    const detail = copied.detail ? ` ${copied.detail}` : "";
    return guests.length
      ? ` Non sono riuscito a mandare l'invito via Google Calendar.${detail}`
      : ` Non sono riuscito a copiarla su Google Calendar.${detail}`;
  }
  await actions.linkGoogle(item.kind, item.id, copied.eventId);
  if (copied.invited) return ` Ho mandato l'invito del calendario a ${guests.join(", ")}.`;
  return " L'ho segnata anche su Google Calendar.";
}

function scopeWindow(scope, now, timeZone) {
  if (scope === "upcoming") {
    return { timeMin: now, timeMax: new Date(now.getTime() + 30 * 86_400_000) };
  }
  const parts = zonedParts(now, timeZone);
  let start = zonedToDate(parts.year, parts.month, parts.day, 0, 0, timeZone);
  if (scope === "tomorrow") start = new Date(start.getTime() + 86_400_000);
  if (scope === "day-after") start = new Date(start.getTime() + 2 * 86_400_000);
  return { timeMin: start, timeMax: new Date(start.getTime() + 86_400_000) };
}

function mergeEventReply(localReply, extra, timeZone) {
  if (extra.length === 0) return localReply;
  const lines = extra.map((event) => `${formatWhen(new Date(event.at), timeZone)} — ${event.title} (Google)`);
  if (/non hai eventi/i.test(localReply)) return `Dal calendario Google:\n${lines.join("\n")}`;
  return `${localReply}\n${lines.join("\n")}`;
}

function agendaSummary(actions, timeZone) {
  const agenda = actions.agenda();
  const lines = [];
  for (const alarm of agenda.alarms.slice(0, 5)) {
    lines.push(`Sveglia ${formatWhen(new Date(alarm.at), timeZone)}: ${alarm.label}`);
  }
  for (const event of agenda.events.slice(0, 5)) {
    lines.push(`Evento ${formatWhen(new Date(event.at), timeZone)}: ${event.title}`);
  }
  return lines.join("\n");
}
