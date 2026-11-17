import { askOllama } from "./ollama.mjs";
import { parseIntent } from "./intents.mjs";
import { cleanTarget, sendOpenClaw, sendTelegramDirect } from "./notify.mjs";
import { formatWhen } from "./time.mjs";

export function createRouter({ store, actions, timeZone, env = process.env }) {
  return {
    async handle(text) {
      const intent = parseIntent(text, new Date(), timeZone);
      const result = await runIntent(intent, { actions, env, timeZone });
      if (intent.type === "chat") {
        const history = store.read().messages.filter((message) => message.role === "user" || message.role === "assistant");
        try {
          const answer = await askOllama(text, history, agendaSummary(actions, timeZone), env);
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

async function runIntent(intent, { actions, env }) {
  switch (intent.type) {
    case "add_alarm":
      return { ...(await actions.addAlarm(intent)), kind: "alarm" };
    case "list_alarms":
      return { ...(await actions.listAlarms()), kind: "alarm" };
    case "cancel_alarm":
      return { ...(await actions.cancelAlarm(intent.query)), kind: "alarm" };
    case "add_event":
      return { ...(await actions.addEvent(intent)), kind: "event" };
    case "list_events":
      return { ...(await actions.listEvents(intent.scope)), kind: "event" };
    case "cancel_event":
      return { ...(await actions.cancelEvent(intent.query)), kind: "event" };
    case "need_time":
      return {
        kind: "clarify",
        reply:
          intent.kind === "alarm"
            ? "A che ora? Per esempio: sveglia alle 7:30, oppure sveglia tra 15 minuti."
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
    case "send":
      return sendMessage(intent, env);
    default:
      return { reply: "", kind: "chat" };
  }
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
