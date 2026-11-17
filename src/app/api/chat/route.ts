import { NextResponse } from "next/server";
import { loadCasa } from "../../../../core/worker.mjs";
import { isAuthorized, missingToken, unauthorized } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!process.env.APP_TOKEN) return missingToken();
  if (!(await isAuthorized(request))) return unauthorized();
  const body = (await request.json().catch(() => ({}))) as { message?: string };
  const message = String(body.message || "").trim();
  if (!message) return NextResponse.json({ error: "Scrivi un messaggio." }, { status: 400 });
  const { router } = loadCasa(process.env);
  const result = await router.handle(message);
  return NextResponse.json(result);
}
