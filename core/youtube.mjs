import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalize } from "./time.mjs";

const STOP = new Set([
  "di",
  "dei",
  "del",
  "della",
  "delle",
  "degli",
  "da",
  "a",
  "il",
  "lo",
  "la",
  "i",
  "gli",
  "le",
  "un",
  "una",
  "the",
  "of",
]);

const GENERIC = new Set([
  "love",
  "musica",
  "canzone",
  "song",
  "music",
  "video",
  "live",
  "rock",
  "pop",
  "jazz",
  "audio",
  "official",
]);

export function significantWords(query) {
  return normalize(query)
    .split(/\s+/)
    .filter((word) => word.length > 1 && !STOP.has(word));
}

export function chooseVideo(query, results) {
  const list = (results || []).filter((item) => item?.id && item?.title).slice(0, 5);
  if (list.length === 0) return { action: "none" };
  const words = significantWords(query);
  const scored = list.map((item) => ({ ...item, score: titleScore(words, item.title) }));
  const [first, second] = scored;
  const generic = words.length === 1 && GENERIC.has(words[0]);
  const tie = Boolean(second && second.score === first.score && generic);
  if (first.score < 1 || tie) return { action: "ask", options: scored.slice(0, 3) };
  return { action: "play", video: first };
}

function titleScore(words, title) {
  if (words.length === 0) return 0;
  const hay = normalize(title);
  const hits = words.filter((word) => hay.includes(word)).length;
  return hits / words.length;
}

export function watchUrl(id) {
  return `https://www.youtube.com/watch?v=${id}`;
}

export function parseYoutubeResults(html) {
  const videos = [];
  const seen = new Set();
  const re = /"videoRenderer"\s*:\s*\{\s*"videoId"\s*:\s*"([\w-]{11})"/g;
  const source = String(html || "");
  let match;
  while ((match = re.exec(source)) && videos.length < 5) {
    const id = match[1];
    if (seen.has(id)) continue;
    const title = titleIn(source.slice(match.index, match.index + 1800));
    if (!title) continue;
    seen.add(id);
    videos.push({ id, title });
  }
  return videos;
}

function titleIn(chunk) {
  const match =
    chunk.match(/"title"\s*:\s*\{\s*"runs"\s*:\s*\[\s*\{\s*"text"\s*:\s*"((?:\\.|[^"\\])*)"/) ||
    chunk.match(/"title"\s*:\s*\{\s*"simpleText"\s*:\s*"((?:\\.|[^"\\])*)"/);
  if (!match) return "";
  return decodeJsonString(match[1]).replace(/\s+/g, " ").trim();
}

function decodeJsonString(value) {
  try {
    return JSON.parse(`"${value}"`);
  } catch {
    return value;
  }
}

export async function searchYoutube(query, fetchImpl = fetch) {
  const response = await fetchImpl("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "accept-language": "it-IT,it;q=0.9",
    },
    body: JSON.stringify({
      context: { client: { clientName: "WEB", clientVersion: "2.20241126.01.00", hl: "it", gl: "IT" } },
      query,
    }),
  });
  if (!response.ok) throw new Error(`YouTube ha risposto ${response.status}.`);
  const html = await response.text();
  const videos = parseYoutubeResults(html);
  if (videos.length === 0) throw new Error("YouTube non ha mostrato video per questa ricerca.");
  return videos;
}

export function braveExecutable(env = process.env, exists = fs.existsSync) {
  const candidates = [
    env.BRAVE_PATH,
    "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
    "C:\\Program Files (x86)\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
    env.LOCALAPPDATA ? `${env.LOCALAPPDATA}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe` : "",
  ].filter(Boolean);
  return candidates.find((candidate) => exists(candidate)) || null;
}

export function isYoutubeWindowTitle(title) {
  return /youtube/i.test(String(title || ""));
}

export function pauseYoutube() {
  return controlYoutube("pause");
}

export function resumeYoutube() {
  return controlYoutube("play");
}

function controlYoutube(action) {
  if (process.platform !== "win32") return Promise.resolve(false);
  const bundled = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "pausa-youtube.ps1");
  const script = fs.existsSync(path.join(process.cwd(), "scripts", "pausa-youtube.ps1"))
    ? path.join(process.cwd(), "scripts", "pausa-youtube.ps1")
    : bundled;
  return runBraveScript(script, { AIEX_YOUTUBE_ACTION: action }, 8000).then((code) => {
    if (code === 0) return action === "play" ? "resumed" : "paused";
    if (code === 5) return "already";
    if (code === 3) return "idle";
    return false;
  });
}

export function openBrowser(url, env = process.env) {
  const target = String(url || "");
  if (!/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(target)) return Promise.resolve(false);
  const brave = braveExecutable(env);
  if (!brave) return Promise.resolve(false);
  if (process.platform !== "win32") return launchBrave(brave, target);
  return reuseYoutubeWindow(target, brave);
}

function reuseYoutubeWindow(url, brave) {
  const bundled = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "riusa-brave.ps1");
  const script = fs.existsSync(path.join(process.cwd(), "scripts", "riusa-brave.ps1"))
    ? path.join(process.cwd(), "scripts", "riusa-brave.ps1")
    : bundled;
  return runBraveScript(script, { AIEX_YOUTUBE_URL: url, AIEX_BRAVE_EXE: brave }, 15000).then((code) => {
    if (code === 0) return "reused";
    if (code === 4) return "launched";
    return false;
  });
}

function runBraveScript(script, extraEnv, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script], {
      windowsHide: true,
      env: { ...process.env, ...extraEnv },
    });
    const timer = setTimeout(() => {
      child.kill();
      resolve(false);
    }, timeoutMs);
    child.on("error", () => {
      clearTimeout(timer);
      resolve(false);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

function launchBrave(brave, target) {
  return new Promise((resolve) => {
    const child = spawn(brave, [target], { detached: true, windowsHide: true, stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.unref();
    resolve("launched");
  });
}
