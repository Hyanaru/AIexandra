import os from "node:os";
import { createActions } from "./actions.mjs";
import { createRouter } from "./router.mjs";
import { sendOpenClaw, sendTelegramDirect } from "./notify.mjs";
import { createStore, defaultDataPath } from "./store.mjs";
import { formatWhen } from "./time.mjs";

export function loadCasa(env = process.env) {
  const timeZone = env.TZ || "Europe/Rome";
  const store = createStore(env.CASA_DATA_PATH || defaultDataPath());
  const actions = createActions(store, timeZone);
  const router = createRouter({ store, actions, timeZone, env });
  return { timeZone, store, actions, router, env };
}

export function lanAddresses(port) {
  const addresses = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === "IPv4" && !entry.internal) addresses.push(`http://${entry.address}:${port}`);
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
    pollTelegram(casa, state).catch((error) => console.error("[casa] telegram", error));
  }
  globalThis.__casaWorker = { tick, state, casa };
  const port = env.PORT || 47821;
  const addresses = lanAddresses(port);
  console.log(`[casa] agenda su ${casa.store.filePath}`);
  console.log(`[casa] dal telefono, stessa rete: ${(addresses[0] || `http://127.0.0.1:${port}`)}`);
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
        if (!message?.text) continue;
        const userId = String(message.from?.id || "");
        if (allowed.size && !allowed.has(userId)) {
          await sendTelegramDirect(message.chat.id, "Questo assistente accetta solo gli utenti indicati in TELEGRAM_ALLOWED_USER_IDS.", casa.env);
          continue;
        }
        const result = await casa.router.handle(message.text);
        await sendTelegramDirect(message.chat.id, result.reply, casa.env);
      }
    } catch (error) {
      console.error("[casa] telegram", error instanceof Error ? error.message : error);
      await new Promise((resolve) => setTimeout(resolve, 5_000));
    }
  }
}
