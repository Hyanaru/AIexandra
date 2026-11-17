import { NextResponse } from "next/server";
import { loadCasa } from "../../../../core/worker.mjs";
import { isAuthorized, missingToken, unauthorized } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!process.env.APP_TOKEN) return missingToken();
  if (!(await isAuthorized(request))) return unauthorized();
  const { store } = loadCasa(process.env);
  return NextResponse.json({ messages: store.read().messages });
}
