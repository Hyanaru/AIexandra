import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  attachmentFromMessage,
  safeFileName,
  saveTelegramFile,
  telegramInboxDir,
  tooLarge,
  uniquePath,
} from "./telegram-inbox.mjs";

test("la cartella predefinita si chiama Telegram, accanto a data", () => {
  const dir = telegramInboxDir({
    AIEXANDRA_DATA_PATH: "C:/percorso/AIexandra/data/aiexandra.json",
  });
  assert.equal(dir.replaceAll("\\", "/"), "C:/percorso/AIexandra/Telegram");
});

test("TELEGRAM_INBOX ha la precedenza", () => {
  assert.equal(telegramInboxDir({ TELEGRAM_INBOX: "D:/Archivio/Telegram" }), "D:/Archivio/Telegram");
});

test("un documento tiene il nome, una foto prende la versione più grande", () => {
  const document = attachmentFromMessage({
    document: { file_id: "doc", file_name: "scheda.pdf", file_size: 12 },
  });
  assert.deepEqual(document, { fileId: "doc", name: "scheda.pdf", size: 12 });

  const photo = attachmentFromMessage({
    photo: [
      { file_id: "small", file_size: 10 },
      { file_id: "large", file_size: 90 },
    ],
  });
  assert.equal(photo.fileId, "large");
  assert.equal(photo.name, "foto.jpg");
});

test("il nome non può uscire dalla cartella", () => {
  assert.equal(safeFileName("..\\..\\Windows\\system.ini"), "system.ini");
  assert.equal(safeFileName("a:b*c?.pdf"), "a_b_c_.pdf");
});

test("un file già presente riceve un suffisso", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "aiex-tg-"));
  await fs.writeFile(path.join(dir, "scheda.pdf"), "uno");
  const next = await uniquePath(dir, "scheda.pdf");
  assert.equal(path.basename(next), "scheda-1.pdf");
  await fs.rm(dir, { recursive: true, force: true });
});

test("oltre 20 MB non si scarica", () => {
  assert.equal(tooLarge({ size: 20 * 1024 * 1024 + 1 }), true);
  assert.equal(tooLarge({ size: 100 }), false);
});

test("il download scrive i byte nella cartella Telegram", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "aiex-tg-"));
  const saved = await saveTelegramFile({
    token: "secret-token",
    fileId: "abc",
    name: "note.txt",
    dir,
    fetchImpl: async (url) => {
      assert.equal(url.includes("secret-token"), true);
      if (url.includes("/getFile")) {
        return { json: async () => ({ ok: true, result: { file_path: "documents/note.txt" } }) };
      }
      return {
        ok: true,
        arrayBuffer: async () => new TextEncoder().encode("ciao").buffer,
      };
    },
  });
  assert.equal(path.basename(saved), "note.txt");
  assert.equal(await fs.readFile(saved, "utf8"), "ciao");
  await fs.rm(dir, { recursive: true, force: true });
});
