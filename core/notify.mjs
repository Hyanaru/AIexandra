import { spawn } from "node:child_process";

export function cleanTarget(channel, target) {
  const value = String(target || "").trim();
  if (channel === "whatsapp") {
    const digits = value.replace(/[^\d+]/g, "");
    if (!/^\+?\d{8,15}$/.test(digits)) return null;
    return digits.startsWith("+") ? digits : `+${digits}`;
  }
  if (value.startsWith("@")) return value.split(/\s+/)[0];
  if (/^-?\d{5,}$/.test(value)) return value;
  return null;
}

export async function sendOpenClaw(channel, target, message, env = process.env) {
  const bin = env.OPENCLAW_BIN || "openclaw";
  return new Promise((resolve) => {
    const child = spawn(
      bin,
      ["message", "send", "--channel", channel, "--target", target, "--message", message],
      { timeout: 25_000, windowsHide: true },
    );
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr?.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      resolve({
        ok: false,
        detail:
          error.code === "ENOENT"
            ? "OpenClaw non è installato. Sul portatile esegui: npm install -g openclaw"
            : error.message,
      });
    });
    child.on("close", (code) => {
      if (code === 0) resolve({ ok: true, detail: stdout.trim() });
      else resolve({ ok: false, detail: (stderr || stdout || `codice ${code}`).trim().slice(0, 500) });
    });
  });
}

export async function sendTelegramDirect(chatId, message, env = process.env) {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) return { ok: false, detail: "Manca TELEGRAM_BOT_TOKEN." };
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: message }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok === false) {
    return { ok: false, detail: payload.description || `Telegram ${response.status}` };
  }
  return { ok: true, detail: "" };
}
