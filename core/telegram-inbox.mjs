import fs from "node:fs/promises";
import path from "node:path";

const MAX_BYTES = 20 * 1024 * 1024;

export function telegramInboxDir(env = process.env) {
  if (env.TELEGRAM_INBOX) return env.TELEGRAM_INBOX;
  const data = env.AIEXANDRA_DATA_PATH;
  const root = data ? path.dirname(path.dirname(data)) : process.cwd();
  return path.join(root, "Telegram");
}

export function attachmentFromMessage(message) {
  if (!message || typeof message !== "object") return null;
  if (message.document) {
    return fileOf(message.document, message.document.file_name || "documento");
  }
  if (message.video) return fileOf(message.video, message.video.file_name || "video.mp4");
  if (message.audio) return fileOf(message.audio, message.audio.file_name || "audio.mp3");
  if (message.voice) return fileOf(message.voice, "nota-vocale.ogg");
  if (message.video_note) return fileOf(message.video_note, "videomessaggio.mp4");
  if (message.animation) {
    return fileOf(message.animation, message.animation.file_name || "animazione.mp4");
  }
  if (Array.isArray(message.photo) && message.photo.length) {
    return fileOf(message.photo[message.photo.length - 1], "foto.jpg");
  }
  return null;
}

function fileOf(item, name) {
  return {
    fileId: item.file_id,
    name,
    size: Number(item.file_size || 0),
  };
}

export function safeFileName(name) {
  const leaf = String(name || "file")
    .replace(/\\/g, "/")
    .split("/")
    .filter(Boolean)
    .pop();
  const base = (leaf || "file")
    .replace(/[<>:"|?*\u0000-\u001f]/g, "_")
    .replace(/[. ]+$/g, "")
    .trim();
  return base || "file";
}

export async function uniquePath(dir, name) {
  const safe = safeFileName(name);
  const ext = path.extname(safe);
  const stem = path.basename(safe, ext) || "file";
  let candidate = path.join(dir, `${stem}${ext}`);
  for (let i = 1; i < 1000; i += 1) {
    try {
      await fs.access(candidate);
      candidate = path.join(dir, `${stem}-${i}${ext}`);
    } catch {
      return candidate;
    }
  }
  return path.join(dir, `${stem}-${Date.now()}${ext}`);
}

export async function saveTelegramFile({ token, fileId, name, dir, fetchImpl = fetch }) {
  const meta = await fetchImpl(
    `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`,
  );
  const payload = await meta.json();
  if (!payload.ok || !payload.result?.file_path) {
    const tooBig = /too big|file is too big/i.test(payload.description || "");
    throw new Error(
      tooBig
        ? "Telegram lascia scaricare al bot solo file fino a 20 MB."
        : payload.description || "Telegram non ha restituito il file.",
    );
  }
  const remote = String(payload.result.file_path);
  const download = await fetchImpl(`https://api.telegram.org/file/bot${token}/${remote}`);
  if (!download.ok) throw new Error(`Download Telegram ${download.status}`);
  const buffer = Buffer.from(await download.arrayBuffer());
  if (buffer.length > MAX_BYTES) {
    throw new Error("Telegram lascia scaricare al bot solo file fino a 20 MB.");
  }
  await fs.mkdir(dir, { recursive: true });
  let finalName = safeFileName(name);
  if (!path.extname(finalName)) {
    const remoteExt = path.extname(remote);
    if (remoteExt && remoteExt.length <= 12) finalName += remoteExt;
  }
  const dest = await uniquePath(dir, finalName);
  await fs.writeFile(dest, buffer);
  return dest;
}

export function tooLarge(attachment) {
  return attachment.size > MAX_BYTES;
}
