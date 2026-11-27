import { NextResponse } from "next/server";
import { deleteGoogleEvent } from "../../../../core/google.mjs";
import { loadCasa } from "../../../../core/worker.mjs";
import { isAuthorized, missingToken, unauthorized } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!process.env.APP_TOKEN) return missingToken();
  if (!(await isAuthorized(request))) return unauthorized();
  const { actions } = loadCasa(process.env);
  return NextResponse.json(actions.agenda());
}

export async function DELETE(request: Request) {
  if (!process.env.APP_TOKEN) return missingToken();
  if (!(await isAuthorized(request))) return unauthorized();
  const url = new URL(request.url);
  const id = url.searchParams.get("id") || "";
  const kind = url.searchParams.get("kind") === "event" ? "event" : "alarm";
  if (id.startsWith("gcal:")) {
    await deleteGoogleEvent(process.env, id.slice(5));
    return NextResponse.json({ reply: "Voce tolta da Google Calendar." });
  }
  const { actions } = loadCasa(process.env);
  const result = await actions.cancelById(kind, id);
  if (result.googleEventId) await deleteGoogleEvent(process.env, result.googleEventId);
  return NextResponse.json({ reply: result.reply });
}
