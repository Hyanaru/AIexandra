import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { memoryContext, readNote, saveNote } from "./obsidian.mjs";

const now = new Date("2026-11-27T10:59:00.000Z");

async function vault() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "aiex-obs-"));
  return { OBSIDIAN_VAULT: root, root };
}

test("ricorda scrive nel diario e non esce dal vault", async () => {
  const env = await vault();
  const file = await saveNote({ body: "domani porto il pane", now, timeZone: "Europe/Rome", env });
  assert.equal(file.replaceAll("\\", "/"), "Memoria/2026-11-27.md");
  const again = await saveNote({ body: "compra il latte", now, timeZone: "Europe/Rome", env });
  assert.equal(again.replaceAll("\\", "/"), file.replaceAll("\\", "/"));
  const text = await fs.readFile(path.join(env.root, file), "utf8");
  assert.match(text, /porto il pane/);
  assert.match(text, /compra il latte/);
  await fs.rm(env.root, { recursive: true, force: true });
});

test("una nota con titolo si rilegge e entra nella memoria", async () => {
  const env = await vault();
  await saveNote({ title: "Spesa", body: "latte e pane", now, timeZone: "Europe/Rome", env });
  const text = await readNote("spesa", env);
  assert.match(text, /latte e pane/);
  const memory = await memoryContext(env);
  assert.match(memory, /latte e pane/);
  await fs.rm(env.root, { recursive: true, force: true });
});
