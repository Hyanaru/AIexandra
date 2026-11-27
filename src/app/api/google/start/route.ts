import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { googleAuthUrl, googleConfigured, redirectUri } from "../../../../../core/google.mjs";
import { isAuthorized, missingToken, unauthorized } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!process.env.APP_TOKEN) return missingToken();
  if (!(await isAuthorized(request))) return unauthorized();
  if (!googleConfigured(process.env)) {
    const email = process.env.GOOGLE_CALENDAR_ID || "tuo@gmail.com";
    const uri = redirectUri(process.env);
    return new NextResponse(instructions(email, uri), {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
  const state = randomBytes(16).toString("hex");
  const response = NextResponse.redirect(googleAuthUrl(process.env, state));
  response.cookies.set("google_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: 600,
  });
  return response;
}

function instructions(email: string, uri: string) {
  return `<!doctype html>
<html lang="it">
<head><meta charset="utf-8"><title>Collega Google Calendar</title></head>
<body style="font-family: Georgia, serif; max-width: 38rem; margin: 3rem auto; line-height: 1.5; color: #241821;">
  <p style="letter-spacing: .18em; font-size: 12px;">A.I.EXANDRA</p>
  <h1>Collega ${email}</h1>
  <p>Manca il client OAuth di Google. Si crea una volta sola, con l'account del calendario.</p>
  <ol>
    <li>Apri Google Cloud, crea un progetto e abilita l'API Google Calendar.</li>
    <li>In Credenziali crea un client OAuth di tipo Applicazione web.</li>
    <li>Aggiungi questo URI di reindirizzamento: <code>${uri}</code></li>
    <li>Nel file .env del portatile scrivi GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET e GOOGLE_CALENDAR_ID=${email}</li>
    <li>Ferma A.I.exandra con Ctrl+C, rilancia scripts\\avvia.ps1 e riapri questo collegamento dal portatile, su 127.0.0.1.</li>
  </ol>
  <p><a href="/">Torna alla dashboard</a></p>
</body>
</html>`;
}
