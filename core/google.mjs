import fs from "node:fs";
import path from "node:path";

const SCOPE = "https://www.googleapis.com/auth/calendar.events";
let cache = { at: 0, key: "", events: [] };

export function googleConfigured(env = process.env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export function calendarId(env = process.env) {
  return env.GOOGLE_CALENDAR_ID || "primary";
}

export function redirectUri(env = process.env) {
  const port = env.PORT || "47821";
  return `http://127.0.0.1:${port}/api/google/callback`;
}

export function tokenFile(env = process.env) {
  const data = env.AIEXANDRA_DATA_PATH;
  const dir = data ? path.dirname(data) : path.join(process.cwd(), "data");
  return path.join(dir, "google-token.json");
}

export function isGoogleConnected(env = process.env) {
  return Boolean(readToken(env)?.refresh_token);
}

export async function googleConnectionLive(env = process.env) {
  if (!isGoogleConnected(env)) return false;
  try {
    await accessToken(env);
    return true;
  } catch {
    return false;
  }
}

export function googleAuthUrl(env = process.env, state) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", env.GOOGLE_CLIENT_ID || "");
  url.searchParams.set("redirect_uri", redirectUri(env));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  if (calendarId(env).includes("@")) url.searchParams.set("login_hint", calendarId(env));
  url.searchParams.set("state", state);
  return url.toString();
}

export async function saveGoogleCode(env, code) {
  const token = await requestToken(env, {
    code,
    redirect_uri: redirectUri(env),
    grant_type: "authorization_code",
  });
  const previous = readToken(env);
  writeToken(env, {
    refresh_token: token.refresh_token || previous?.refresh_token,
    access_token: token.access_token,
    expiry: Date.now() + Number(token.expires_in || 3600) * 1000,
  });
  cache = { at: 0, key: "", events: [] };
}

export async function listUpcoming(env = process.env, window = {}) {
  if (!isGoogleConnected(env)) return [];
  let events = [];
  try {
    events = await loadEvents(env);
  } catch {
    return [];
  }
  const min = window.timeMin ? new Date(window.timeMin).getTime() : Date.now() - 60_000;
  const max = window.timeMax ? new Date(window.timeMax).getTime() : min + 30 * 86_400_000;
  return events.filter((event) => {
    const at = new Date(event.at).getTime();
    return at >= min && at < max;
  });
}

export async function insertGoogleEvent(env, { title, at, timeZone, reminder, attendees = [], durationMinutes, notify = true }) {
  if (!googleConfigured(env) || !isGoogleConnected(env)) return { ok: false, skipped: true };
  try {
    const start = new Date(at);
    const minutes = durationMinutes || (reminder ? 5 : 30);
    const end = new Date(start.getTime() + minutes * 60_000);
    const guests = attendees.filter(Boolean);
    const query = guests.length && notify ? "?sendUpdates=all" : "";
    const body = {
      summary: title,
      start: { dateTime: start.toISOString(), timeZone },
      end: { dateTime: end.toISOString(), timeZone },
      reminders: reminder
        ? { useDefault: false, overrides: [{ method: "popup", minutes: 0 }] }
        : { useDefault: true },
    };
    if (guests.length) body.attendees = guests.map((email) => ({ email }));
    const payload = await calendarFetch(
      env,
      `/calendars/${encodeURIComponent(calendarId(env))}/events${query}`,
      { method: "POST", body },
    );
    cache = { at: 0, key: "", events: [] };
    return { ok: true, skipped: false, eventId: payload.id, invited: guests.length > 0 };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Google Calendar non ha risposto.";
    return { ok: false, skipped: false, detail };
  }
}

export async function deleteGoogleEvent(env, eventId) {
  if (!eventId || !isGoogleConnected(env)) return;
  try {
    await calendarFetch(env, `/calendars/${encodeURIComponent(calendarId(env))}/events/${encodeURIComponent(eventId)}`, {
      method: "DELETE",
    });
    cache = { at: 0, key: "", events: [] };
  } catch {
    // The local item is already gone. A failed remote delete should not block the reply.
  }
}

async function loadEvents(env) {
  const key = `${tokenFile(env)}:${calendarId(env)}`;
  if (cache.key === key && Date.now() - cache.at < 30_000) return cache.events;
  const timeMin = new Date(Date.now() - 60_000).toISOString();
  const timeMax = new Date(Date.now() + 60 * 86_400_000).toISOString();
  const query = new URLSearchParams({
    timeMin,
    timeMax,
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "50",
  });
  const payload = await calendarFetch(env, `/calendars/${encodeURIComponent(calendarId(env))}/events?${query}`);
  const events = (payload.items || [])
    .filter((item) => item.status !== "cancelled")
    .map((item) => ({
      id: item.id,
      title: item.summary || "Senza titolo",
      at: new Date(item.start?.dateTime || item.start?.date).toISOString(),
    }))
    .filter((item) => item.at !== "Invalid Date" && !Number.isNaN(new Date(item.at).getTime()));
  cache = { at: Date.now(), key, events };
  return events;
}

async function calendarFetch(env, pathname, { method = "GET", body } = {}) {
  const access = await accessToken(env);
  const response = await fetch(`https://www.googleapis.com/calendar/v3${pathname}`, {
    method,
    headers: {
      authorization: `Bearer ${access}`,
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (method === "DELETE" && (response.status === 204 || response.status === 404)) return {};
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const reason = payload.error?.errors?.[0]?.reason || payload.error || "";
    const message = payload.error?.message || payload.error_description || "";
    const detail = [reason, message].filter((part) => part && part !== reason).join(": ") || reason || message;
    throw new Error(`Google Calendar ha risposto ${response.status}. ${String(detail).slice(0, 280)}`.trim());
  }
  return response.json();
}

async function accessToken(env) {
  const saved = readToken(env);
  if (!saved?.refresh_token) throw new Error("Google Calendar non è collegato.");
  if (saved.access_token && saved.expiry > Date.now() + 60_000) return saved.access_token;
  const token = await requestToken(env, {
    refresh_token: saved.refresh_token,
    grant_type: "refresh_token",
  });
  const next = {
    refresh_token: saved.refresh_token,
    access_token: token.access_token,
    expiry: Date.now() + Number(token.expires_in || 3600) * 1000,
  };
  writeToken(env, next);
  return next.access_token;
}

async function requestToken(env, fields) {
  const body = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID || "",
    client_secret: env.GOOGLE_CLIENT_SECRET || "",
    ...fields,
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const description = String(payload.error_description || "");
    if (payload.error === "invalid_grant" || /expired or revoked/i.test(description)) {
      clearToken(env);
      throw new Error("Il collegamento a Google Calendar è scaduto. Sul PC apri la dashboard e premi Collega Google Calendar.");
    }
    throw new Error(description || "Autorizzazione Google non riuscita.");
  }
  return payload;
}

function clearToken(env) {
  try {
    fs.unlinkSync(tokenFile(env));
  } catch {
    // Already gone.
  }
}

function readToken(env) {
  try {
    return JSON.parse(fs.readFileSync(tokenFile(env), "utf8"));
  } catch {
    return null;
  }
}

function writeToken(env, token) {
  const file = tokenFile(env);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(token, null, 2));
}
