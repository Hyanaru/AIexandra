import { NextResponse } from "next/server";
import { googleConnectionLive, listUpcoming } from "../../../../core/google.mjs";
import { ollamaHealthy } from "../../../../core/ollama.mjs";
import { tailscaleInfo } from "../../../../core/tailscale.mjs";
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
  const agenda = actions.agenda() as {
    alarms: { googleEventId?: string; at: string }[];
    events: { id: string; title: string; at: string; status: string; googleEventId?: string; source?: string }[];
    fired: unknown[];
  };
  const remote = await listUpcoming(process.env);
  const known = new Set(
    [...agenda.events, ...agenda.alarms].map((item) => item.googleEventId).filter(Boolean),
  );
  agenda.events = [
    ...agenda.events,
    ...remote
      .filter((event: { id: string; title: string; at: string }) => !known.has(event.id))
      .map((event: { id: string; title: string; at: string }) => ({
        id: `gcal:${event.id}`,
        title: event.title,
        at: event.at,
        status: "scheduled",
        source: "google",
      })),
  ].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return NextResponse.json({
    ollama: ollama.ok,
    model: ollama.model,
    pulled: Boolean(ollama.pulled),
    addresses: lanAddresses(port),
    tailscaleUrl: (await tailscaleInfo(port)).url,
    telegram,
    whatsappNotify: Boolean(process.env.WHATSAPP_NOTIFY_TO),
    googleConnected: await googleConnectionLive(process.env),
    googleEmail: process.env.GOOGLE_CALENDAR_ID || "",
    agenda,
  });
}
