import os from "node:os";
import { createActions } from "./actions.mjs";
import { createRouter } from "./router.mjs";
import { sendOpenClaw, sendTelegramDirect } from "./notify.mjs";
import { createStore, defaultDataPath } from "./store.mjs";
import {
  attachmentFromMessage,
  saveTelegramFile,
  telegramInboxDir,
  tooLarge,
} from "./telegram-inbox.mjs";
import { formatWhen } from "./time.mjs";
import { HOME_NAME, preferredLanIp, startLocalName } from "./local-name.mjs";
import { isTailnetIp, publishTailscale } from "./tailscale.mjs";

export function loadCasa(env = process.env) {
  const timeZone = env.TZ || "Europe/Rome";
  const store = createStore(defaultDataPath(env));
  const actions = createActions(store, timeZone);
  const router = createRouter({ store, actions, timeZone, env });
  return { timeZone, store, actions, router, env };
}

export function lanAddresses(port) {
  const addresses = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === "IPv4" && !entry.internal && !isTailnetIp(entry.address)) {
        addresses.push(`http://${entry.address}:${port}`);
      }
    }
  }
  return addresses;
}

export function startWorker(env = process.env) {
  if (globalThis.__casaWorker) return globalThis.__casaWorker;
  const casa = loadCasa(env);
  const state = { stopped: false, offset: 0 };
  const tick = setInterval(() => {
    fireAlarms(casa).catch((error) => console.error("[casa] sveglia", error));
  }, 10_000);
  tick.unref?.();
  if ((env.TELEGRAM_TRANSPORT || "direct") === "direct" && env.TELEGRAM_BOT_TOKEN) {
    console.log(`[casa] file Telegram in ${telegramInboxDir(env)}`);
    pollTelegram(casa, state).catch((error) => console.error("[casa] telegram", error));
  }
  globalThis.__casaWorker = { tick, state, casa };
  const port = env.PORT || 47821;
  const addresses = lanAddresses(port);
  startLocalName(port);
  const lan = preferredLanIp();
  console.log(`[casa] agenda su ${casa.store.filePath}`);
  console.log(`[casa] nel browser: http://${HOME_NAME}`);
  console.log(`[casa] DNS del telefono: ${lan || "nessun indirizzo Wi-Fi"}`);
  console.log(`[casa] dal telefono, stessa rete: ${(addresses.find((item) => item.includes(lan)) || addresses[0] || `http://127.0.0.1:${port}`)}`);
  publishTailscale(port, env)
    .then((info) => {
      if (info.url) console.log(`[casa] dal telefono, con Tailscale: ${info.url}`);
      else if (info.authUrl) console.log(`[casa] Tailscale chiede l'accesso: ${info.authUrl}`);
      else console.log("[casa] Tailscale non è collegato");
    })
    .catch((error) => console.error("[casa] tailscale", error));
  return globalThis.__casaWorker;
}

async function fireAlarms(casa) {
  const due = await casa.actions.takeDue(new Date());
  for (const alarm of due) {
    const text = `Sveglia: ${alarm.label}. Ora prevista ${formatWhen(new Date(alarm.at), casa.timeZone)}.`;
    await casa.store.addMessage("assistant", text);
    await notifyAlarm(text, casa.env);
  }
}

async function notifyAlarm(text, env) {
  const transport = env.TELEGRAM_TRANSPORT || "direct";
  const ids = (env.TELEGRAM_ALLOWED_USER_IDS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (transport === "direct" && env.TELEGRAM_BOT_TOKEN) {
    for (const id of ids) await sendTelegramDirect(id, text, env);
  } else {
    for (const id of ids) await sendOpenClaw("telegram", id, text, env);
  }
  if (env.WHATSAPP_NOTIFY_TO) {
    await sendOpenClaw("whatsapp", env.WHATSAPP_NOTIFY_TO, text, env);
  }
}

function telegramCommand(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed.startsWith("/")) return null;
  const command = trimmed.slice(1).split(/[\s@]/)[0].toLowerCase();
  if (command === "start" || command === "aiuto" || command === "help") return "help";
  if (command === "sveglie") return "che sveglie ho";
  if (command === "oggi") return "cosa ho oggi";
  return null;
}

function telegramHelp() {
  return [
    "Sono A.I.exandra, sul portatile. Rispondo solo mentre la finestra di avvia.ps1 resta aperta.",
    "",
    "Scrivi come nella dashboard:",
    "sveglia alle 7:30",
    "che sveglie ho",
    "imposta un evento alle 13:00 chiamato \"Riunione\"",
    "crea un evento per la serata di dnd domani alle 21 e mandalo a nome@gmail.com",
    "cosa ho oggi",
    "riproduci papercut",
    "ferma",
    "pausa",
    "riprendi",
    "ricorda che domani porto il pane",
    "scrivi una nota Spesa: latte e pane",
    "",
    "File, foto, video e vocali li salvo nella cartella Telegram di questo PC. Fino a 20 MB.",
    "",
    "Le altre frasi le rispondo con Qwen, in locale.",
  ].join("\n");
}

async function pollTelegram(casa, state) {
  const token = casa.env.TELEGRAM_BOT_TOKEN;
  const allowed = new Set(
    (casa.env.TELEGRAM_ALLOWED_USER_IDS || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );
  while (!state.stopped) {
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${token}/getUpdates?timeout=25&offset=${state.offset}`,
      );
      const payload = await response.json();
      for (const update of payload.result || []) {
        state.offset = update.update_id + 1;
        const message = update.message;
        if (!message) continue;
        const text = message.text || message.caption || "";
        const attachment = attachmentFromMessage(message);
        if (!text && !attachment) continue;
        const userId = String(message.from?.id || "");
        if (allowed.size && !allowed.has(userId)) {
          await sendTelegramDirect(message.chat.id, "Questo assistente accetta solo gli utenti indicati in TELEGRAM_ALLOWED_USER_IDS.", casa.env);
          continue;
        }
        if (attachment) {
          await saveIncomingFile(message.chat.id, attachment, casa.env);
        }
        if (!text) continue;
        const command = telegramCommand(text);
        if (command === "help") {
          await sendTelegramDirect(message.chat.id, telegramHelp(), casa.env);
          continue;
        }
        const result = await casa.router.handle(command || text);
        await sendTelegramDirect(message.chat.id, result.reply, casa.env);
      }
    } catch (error) {
      console.error("[casa] telegram", error instanceof Error ? error.message : error);
      await new Promise((resolve) => setTimeout(resolve, 5_000));
    }
  }
}

async function saveIncomingFile(chatId, attachment, env) {
  if (!attachment.fileId) {
    await sendTelegramDirect(chatId, "Telegram non ha indicato quale file scaricare.", env);
    return;
  }
  if (tooLarge(attachment)) {
    await sendTelegramDirect(chatId, "Telegram lascia scaricare al bot solo file fino a 20 MB.", env);
    return;
  }
  try {
    const saved = await saveTelegramFile({
      token: env.TELEGRAM_BOT_TOKEN,
      fileId: attachment.fileId,
      name: attachment.name,
      dir: telegramInboxDir(env),
    });
    await sendTelegramDirect(chatId, `Salvato sul PC:\n${saved}`, env);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "errore sconosciuto";
    await sendTelegramDirect(chatId, `Non sono riuscito a salvare il file. ${detail}`, env);
  }
}
