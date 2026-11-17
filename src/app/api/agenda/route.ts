import { NextResponse } from "next/server";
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
  const { actions } = loadCasa(process.env);
  const result = await actions.cancelById(kind, id);
  return NextResponse.json(result);
}
