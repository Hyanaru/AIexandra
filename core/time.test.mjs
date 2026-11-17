import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createActions } from "./actions.mjs";
import { createStore } from "./store.mjs";
import { zonedToDate } from "./time.mjs";

test("la mezzanotte di Roma in inverno è le 23 UTC del giorno prima", () => {
  const date = zonedToDate(2026, 11, 18, 7, 30, "Europe/Rome");
  assert.equal(date.toISOString(), "2026-11-18T06:30:00.000Z");
});

test("aggiunge e cancella sveglia ed evento", async () => {
  const file = path.join(os.tmpdir(), `casa-${Date.now()}.json`);
  const store = createStore(file);
  const actions = createActions(store, "Europe/Rome");
  const at = zonedToDate(2026, 11, 18, 7, 30, "Europe/Rome").toISOString();
  const added = await actions.addAlarm({ at, label: "palestra" });
  assert.match(added.reply, /palestra/);
  const listed = await actions.listAlarms();
  assert.match(listed.reply, /07:30/);
  const cancelled = await actions.cancelAlarm("palestra");
  assert.match(cancelled.reply, /cancellato/i);
  assert.match((await actions.listAlarms()).reply, /Non hai sveglie/);

  await actions.addEvent({ at, title: "Dentista" });
  const events = await actions.listEvents("upcoming", new Date("2026-11-17T15:00:00.000Z"));
  assert.match(events.reply, /Dentista/);
  assert.match((await actions.cancelEvent("dent")).reply, /Dentista/);
  fs.rmSync(file, { force: true });
});

test("una sveglia scaduta viene consegnata una sola volta", async () => {
  const file = path.join(os.tmpdir(), `casa-due-${Date.now()}.json`);
  const store = createStore(file);
  const actions = createActions(store, "Europe/Rome");
  await actions.addAlarm({ at: new Date(Date.now() - 1000).toISOString(), label: "ora" });
  const first = await actions.takeDue(new Date());
  const second = await actions.takeDue(new Date());
  assert.equal(first.length, 1);
  assert.equal(second.length, 0);
  fs.rmSync(file, { force: true });
});
