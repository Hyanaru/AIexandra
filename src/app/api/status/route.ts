import { NextResponse } from "next/server";
import { ollamaHealthy } from "../../../../core/ollama.mjs";
import { lanAddresses, loadCasa } from "../../../../core/worker.mjs";
import { isAuthorized, missingToken, unauthorized } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!process.env.APP_TOKEN) return missingToken();
  if (!(await isAuthorized(request))) return unauthorized();
  const ollama = await ollamaHealthy(process.env);
  const port = process.env.PORT || "47821";
  const transport = process.env.TELEGRAM_TRANSPORT || "direct";
  const telegram = process.env.TELEGRAM_BOT_TOKEN
    ? transport === "openclaw"
      ? "openclaw"
      : "direct"
    : "off";
  const { actions } = loadCasa(process.env);
  return NextResponse.json({
    ollama: ollama.ok,
    model: ollama.model,
    pulled: Boolean(ollama.pulled),
    addresses: lanAddresses(port),
    telegram,
    whatsappNotify: Boolean(process.env.WHATSAPP_NOTIFY_TO),
    agenda: actions.agenda(),
  });
}
