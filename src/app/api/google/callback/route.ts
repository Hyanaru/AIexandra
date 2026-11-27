import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { saveGoogleCode } from "../../../../../core/google.mjs";
import { isAuthorized, missingToken, unauthorized } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!process.env.APP_TOKEN) return missingToken();
  if (!(await isAuthorized(request))) return unauthorized();
  const url = new URL(request.url);
  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  const expected = (await cookies()).get("google_oauth_state")?.value || "";
  if (!code || !state || state !== expected) {
    return NextResponse.json({ error: "Collegamento Google annullato." }, { status: 400 });
  }
  try {
    await saveGoogleCode(process.env, code);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Autorizzazione Google non riuscita.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
  const port = process.env.PORT || "47821";
  const response = NextResponse.redirect(`http://127.0.0.1:${port}/`);
  response.cookies.set("google_oauth_state", "", { path: "/", maxAge: 0 });
  return response;
}
