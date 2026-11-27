import fs from "node:fs/promises";
import path from "node:path";

export function vaultRoot(env = process.env) {
  if (env.OBSIDIAN_VAULT) return path.resolve(env.OBSIDIAN_VAULT);
  return path.resolve(process.cwd(), "obsidian");
}

function memoryDir(env) {
  return path.join(vaultRoot(env), "Memoria");
}

export function safeNoteName(title) {
  const cleaned = String(title || "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/^\.+/, "")
    .replace(/[. ]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned;
}

function insideVault(env, target) {
  const root = path.resolve(vaultRoot(env));
  const resolved = path.resolve(target);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new Error("La nota deve restare dentro il vault.");
  }
  if (resolved.startsWith(path.join(root, ".obsidian") + path.sep) || resolved === path.join(root, ".obsidian")) {
    throw new Error("Non scrivo dentro la cartella di sistema di Obsidian.");
  }
  return resolved;
}

export async function saveNote({ title = "", body, now = new Date(), timeZone = "Europe/Rome", env = process.env }) {
  const text = String(body || "").trim();
  if (!text) throw new Error("La nota è vuota.");
  const root = memoryDir(env);
  await fs.mkdir(root, { recursive: true });
  const name = safeNoteName(title);
  const file = insideVault(env, name ? path.join(root, `${name}.md`) : path.join(root, `${dayKey(now, timeZone)}.md`));
  const stamp = clock(now, timeZone);
  const block = name ? `\n\n## ${stamp}\n\n${text}\n` : `\n- ${stamp} — ${text.replace(/\s+/g, " ")}\n`;
  let exists = true;
  try {
    await fs.access(file);
  } catch {
    exists = false;
  }
  if (!exists) {
    const heading = name ? `# ${name}\n` : `# ${dayLabel(now, timeZone)}\n`;
    await fs.writeFile(file, heading + block, "utf8");
  } else {
    await fs.appendFile(file, block, "utf8");
  }
  return path.relative(vaultRoot(env), file);
}

export async function listNoteFiles(env = process.env) {
  const files = [];
  await walk(vaultRoot(env), files);
  const stats = await Promise.all(
    files.map(async (file) => ({ file, mtime: (await fs.stat(file)).mtimeMs })),
  );
  return stats.sort((a, b) => b.mtime - a.mtime).map((item) => item.file);
}

async function walk(dir, files) {
  let entries = [];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, files);
    else if (entry.name.toLowerCase().endsWith(".md")) files.push(full);
    if (files.length > 80) return;
  }
}

export async function readNote(title, env = process.env) {
  const name = safeNoteName(title).replace(/\.md$/i, "");
  if (!name) return null;
  const files = await listNoteFiles(env);
  const wanted = name.toLowerCase();
  const found = files.find((file) => path.basename(file, ".md").toLowerCase() === wanted);
  if (!found) return null;
  return fs.readFile(insideVault(env, found), "utf8");
}

export async function memoryContext(env = process.env, limit = 1400) {
  const files = await listNoteFiles(env);
  const chunks = [];
  let used = 0;
  for (const file of files.slice(0, 6)) {
    const text = (await fs.readFile(file, "utf8")).trim();
    if (!text) continue;
    const label = path.relative(vaultRoot(env), file);
    const room = limit - used;
    if (room < 80) break;
    const excerpt = text.slice(0, room);
    chunks.push(`## ${label}\n${excerpt}`);
    used += excerpt.length;
  }
  return chunks.join("\n\n");
}

function parts(now, timeZone) {
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  return Object.fromEntries(formatted.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
}

function dayKey(now, timeZone) {
  const value = parts(now, timeZone);
  return `${value.year}-${value.month}-${value.day}`;
}

function dayLabel(now, timeZone) {
  return new Intl.DateTimeFormat("it-IT", { timeZone, dateStyle: "full" }).format(now);
}

function clock(now, timeZone) {
  const value = parts(now, timeZone);
  return `${value.hour}:${value.minute}`;
}
