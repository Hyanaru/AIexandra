import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(root, ".env");
const homeConfig = path.join(os.homedir(), ".openclaw", "openclaw.json");

const env = readEnv(envPath);
const workspace = root;
const model = env.OLLAMA_MODEL || "qwen2.5:3b";
const numCtx = Number(env.OLLAMA_NUM_CTX || 4096);
const telegram = env.TELEGRAM_BOT_TOKEN || "";
const allowed = (env.TELEGRAM_ALLOWED_USER_IDS || "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
const whatsapp = env.WHATSAPP_ALLOW_FROM || "";

const config = {
  gateway: {
    bind: "lan",
    port: 18789,
    auth: {
      mode: "token",
      token: env.OPENCLAW_GATEWAY_TOKEN || randomToken(),
    },
  },
  agents: {
    defaults: {
      workspace,
      model: { primary: `ollama/${model}` },
    },
  },
  models: {
    providers: {
      ollama: {
        baseUrl: env.OLLAMA_HOST || "http://127.0.0.1:11434",
        apiKey: "ollama-local",
        api: "ollama",
        timeoutSeconds: 300,
        maxTokens: 1024,
        models: [
          {
            id: model,
            name: model,
            reasoning: false,
            input: ["text"],
            contextTokens: numCtx,
            params: { num_ctx: numCtx, temperature: 0.4, keep_alive: "30m" },
          },
        ],
      },
    },
  },
  channels: {
    ...(telegram
      ? {
          telegram: {
            enabled: true,
            botToken: telegram,
            dmPolicy: "allowlist",
            allowFrom: allowed,
          },
        }
      : {}),
    whatsapp: {
      enabled: true,
      dmPolicy: whatsapp ? "allowlist" : "pairing",
      allowFrom: whatsapp ? [whatsapp] : [],
      selfChatMode: true,
    },
  },
};

if (!env.OPENCLAW_GATEWAY_TOKEN) {
  upsertEnv("OPENCLAW_GATEWAY_TOKEN", config.gateway.auth.token);
}

if (fs.existsSync(homeConfig)) {
  const snippet = path.join(root, "openclaw", "da-unire.json");
  fs.mkdirSync(path.dirname(snippet), { recursive: true });
  fs.writeFileSync(snippet, JSON.stringify(config, null, 2));
  console.log("OpenClaw ha già una configurazione. Non la sovrascrivo.");
  console.log(`Frammento scritto in ${snippet}`);
  console.log("Uniscilo a mano con ~/.openclaw/openclaw.json, poi riavvia il gateway.");
} else {
  fs.mkdirSync(path.dirname(homeConfig), { recursive: true });
  fs.writeFileSync(homeConfig, JSON.stringify(config, null, 2));
  console.log(`Configurazione OpenClaw scritta in ${homeConfig}`);
}

console.log("Poi, sul portatile:");
console.log("  npm install -g openclaw");
console.log("  ollama pull " + model);
console.log("  openclaw plugins install @openclaw/whatsapp");
console.log("  openclaw channels login --channel whatsapp");
console.log("  openclaw gateway");
if (telegram) {
  console.log("Telegram è nel config. In A.I.exandra imposta TELEGRAM_TRANSPORT=openclaw, altrimenti i due programmi si contendono lo stesso bot.");
}

function readEnv(file) {
  if (!fs.existsSync(file)) return {};
  const values = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) values[match[1]] = match[2];
  }
  return values;
}

function upsertEnv(key, value) {
  const current = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
  const next = current.includes(`${key}=`)
    ? current
    : `${current.trim()}\n${key}=${value}\n`;
  fs.writeFileSync(envPath, next.endsWith("\n") ? next : `${next}\n`);
}

function randomToken() {
  return crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
}
