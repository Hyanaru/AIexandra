import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const expected = process.env.APP_TOKEN || "";
  if (!expected) {
    return NextResponse.json({ error: "Manca APP_TOKEN nel file .env." }, { status: 503 });
  }
  const body = (await request.json().catch(() => ({}))) as { token?: string };
  const given = String(body.token || "");
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  const matches = a.length === b.length && timingSafeEqual(a, b);
  if (!matches) {
    return NextResponse.json({ error: "Codice non valido." }, { status: 401 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set("alexandra_session", expected, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}
