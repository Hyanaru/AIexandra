import assert from "node:assert/strict";
import test from "node:test";
import { parseFollowUp, parseIntent } from "./intents.mjs";
import { zonedToDate } from "./time.mjs";

const TZ = "Europe/Rome";
const now = zonedToDate(2026, 11, 17, 16, 0, TZ);

function at(year, month, day, hour, minute) {
  return zonedToDate(year, month, day, hour, minute, TZ).toISOString();
}

test("sveglia alle 7:30 passa al mattino dopo", () => {
  const intent = parseIntent("sveglia alle 7:30", now, TZ);
  assert.equal(intent.type, "add_alarm");
  assert.equal(intent.at, at(2026, 11, 18, 7, 30));
  assert.equal(intent.label, "Sveglia");
});

test("sveglia di sera e sveglia ancora oggi", () => {
  assert.equal(parseIntent("sveglia alle 7 di sera", now, TZ).at, at(2026, 11, 17, 19, 0));
  assert.equal(parseIntent("sveglia alle 23:15", now, TZ).at, at(2026, 11, 17, 23, 15));
});

test("sveglia tra minuti e con etichetta", () => {
  const relative = parseIntent("imposta una sveglia tra 15 minuti", now, TZ);
  assert.equal(relative.type, "add_alarm");
  assert.equal(new Date(relative.at).getTime() - now.getTime(), 15 * 60_000);

  const labeled = parseIntent("sveglia alle 7 per la palestra", now, TZ);
  assert.equal(labeled.label, "palestra");
});

test("evento con giorno della settimana", () => {
  const intent = parseIntent("metti in calendario riunione venerdì alle 10", now, TZ);
  assert.equal(intent.type, "add_event");
  assert.equal(intent.title, "riunione");
  assert.equal(intent.at, at(2026, 11, 20, 10, 0));
});

test("imposta un evento con il titolo tra virgolette", () => {
  const morning = zonedToDate(2026, 11, 18, 12, 41, TZ);
  const intent = parseIntent('Imposta un evento alle 13:00 chiamato "TEST AIexandra"', morning, TZ);
  assert.equal(intent.type, "add_event");
  assert.equal(intent.title, "TEST AIexandra");
  assert.equal(intent.at, at(2026, 11, 18, 13, 0));
});

test("crea un evento e manda l'invito via mail", () => {
  const intent = parseIntent(
    "crea un evento per la serata di dnd domani alle 21 e mandalo a ospite@example.com",
    now,
    TZ,
  );
  assert.equal(intent.type, "add_event");
  assert.equal(intent.title, "serata di dnd");
  assert.deepEqual(intent.guests, ["ospite@example.com"]);
  assert.equal(intent.at, at(2026, 11, 18, 21, 0));
});

test("senza orario tiene l'indirizzo per l'invito", () => {
  const intent = parseIntent(
    "crea un evento per la serata di dnd e mandalo a ospite@example.com",
    now,
    TZ,
  );
  assert.equal(intent.type, "need_time");
  assert.deepEqual(intent.guests, ["ospite@example.com"]);
  const follow = parseFollowUp(
    "domani alle 21",
    "A che ora è l'evento? Poi mando l'invito a ospite@example.com.",
    "crea un evento per la serata di dnd e mandalo a ospite@example.com",
    now,
    TZ,
  );
  assert.equal(follow.type, "add_event");
  assert.equal(follow.title, "serata di dnd");
  assert.deepEqual(follow.guests, ["ospite@example.com"]);
  assert.equal(follow.at, at(2026, 11, 18, 21, 0));
});

test("evento dentista domani", () => {
  const intent = parseIntent("aggiungi evento dentista domani alle 15:30", now, TZ);
  assert.equal(intent.type, "add_event");
  assert.equal(intent.title, "dentista");
  assert.equal(intent.at, at(2026, 11, 18, 15, 30));
});

test("elenchi e cancellazioni", () => {
  assert.equal(parseIntent("che sveglie ho", now, TZ).type, "list_alarms");
  assert.deepEqual(parseIntent("cosa ho oggi", now, TZ), { type: "list_events", scope: "today" });
  assert.equal(parseIntent("cancella la sveglia delle 7:30", now, TZ).query, "7:30");
  assert.equal(parseIntent("elimina evento dentista", now, TZ).query, "dentista");
});

test("messaggi whatsapp e telegram", () => {
  const wa = parseIntent("manda un whatsapp a +39 333 123 4567 dicendo arrivo tra dieci minuti", now, TZ);
  assert.equal(wa.channel, "whatsapp");
  assert.equal(wa.target, "+39 333 123 4567");
  assert.equal(wa.message, "arrivo tra dieci minuti");

  const tg = parseIntent("scrivi su telegram a @marco: porto il pane", now, TZ);
  assert.equal(tg.channel, "telegram");
  assert.equal(tg.target, "@marco");
  assert.equal(tg.message, "porto il pane");
});

test("le domande restano chat", () => {
  assert.equal(parseIntent("che tempo fa a Roma", now, TZ).type, "chat");
  assert.equal(parseIntent("che cos'è un calendario", now, TZ).type, "chat");
  assert.equal(parseIntent("ciao", now, TZ).type, "chat");
});

test("per le 13:08 di oggi è una sveglia", () => {
  const morning = zonedToDate(2026, 11, 18, 11, 46, TZ);
  const intent = parseIntent("metti una sveglia per le 13:08 di oggi", morning, TZ);
  assert.equal(intent.type, "add_alarm");
  assert.equal(intent.at, at(2026, 11, 18, 13, 8));
  assert.equal(intent.label, "Sveglia");
});

test("l'ora da sola completa la sveglia chiesta prima", () => {
  const morning = zonedToDate(2026, 11, 18, 11, 46, TZ);
  const intent = parseFollowUp(
    "13:08",
    "A che ora? Per esempio: sveglia alle 7:30, oppure sveglia tra 15 minuti.",
    "metti una sveglia",
    morning,
    TZ,
  );
  assert.equal(intent.type, "add_alarm");
  assert.equal(intent.at, at(2026, 11, 18, 13, 8));
});

test("manca l'ora", () => {
  assert.equal(parseIntent("imposta una sveglia", now, TZ).type, "need_time");
  assert.equal(parseIntent("aggiungi evento dentista", now, TZ).type, "need_time");
});

test("riproduci papercut è una ricerca, senza titolo chiede il brano", () => {
  assert.deepEqual(parseIntent("riproduci papercut", now, TZ), { type: "play", query: "papercut" });
  assert.deepEqual(parseIntent("fammi sentire la canzone papercut", now, TZ), { type: "play", query: "papercut" });
  assert.equal(parseIntent("riproduci", now, TZ).type, "need_track");
  assert.equal(parseIntent("riproduci una canzone", now, TZ).type, "need_track");
  assert.equal(parseIntent("metti una sveglia alle 7:30", now, TZ).type, "add_alarm");
});

test("ferma e pausa fermano la musica, non una sveglia", () => {
  for (const phrase of [
    "ferma",
    "pausa",
    "stop",
    "stoppa",
    "interrompi",
    "metti in pausa",
    "puoi fermare la musica",
    "ferma il video",
    "pausa youtube",
    "basta musica",
    "mettila in pausa",
  ]) {
    assert.equal(parseIntent(phrase, now, TZ).type, "pause_media", phrase);
  }
  assert.equal(parseIntent("ferma la sveglia delle 7", now, TZ).type, "chat");
  assert.equal(parseIntent("riproduci papercut", now, TZ).type, "play");
});

test("riprendi fa ripartire la musica, continua da sola resta chat", () => {
  for (const phrase of [
    "riprendi",
    "riprendi la musica",
    "fai ripartire",
    "fallo ripartire",
    "puoi farla ripartire",
    "togli la pausa",
    "continua il video",
    "riproduci ancora",
    "rimetti la musica",
  ]) {
    assert.equal(parseIntent(phrase, now, TZ).type, "resume_media", phrase);
  }
  assert.equal(parseIntent("continua", now, TZ).type, "chat");
  assert.equal(parseIntent("continua a parlare", now, TZ).type, "chat");
  assert.equal(parseIntent("pausa", now, TZ).type, "pause_media");
});

test("ricorda e scrivi una nota nel vault", () => {
  assert.deepEqual(parseIntent("ricorda che domani porto il pane", now, TZ), {
    type: "save_note",
    title: "",
    body: "domani porto il pane",
  });
  const named = parseIntent('scrivi una nota "Spesa": latte e pane', now, TZ);
  assert.equal(named.type, "save_note");
  assert.equal(named.title, "Spesa");
  assert.equal(named.body, "latte e pane");
  assert.equal(parseIntent("scrivi una nota", now, TZ).type, "need_note");
  assert.equal(parseIntent("cosa ricordi", now, TZ).type, "list_notes");
  assert.equal(parseIntent("leggi la nota Spesa", now, TZ).title, "spesa");
  assert.equal(parseIntent("scrivi su telegram a @marco: porto il pane", now, TZ).type, "send");
});

test("il numero sceglie il video chiesto prima", () => {
  const asked = "Quale video apro?\n1. Love\n2. Love Song";
  const first = parseFollowUp("1", asked, "riproduci love", now, TZ);
  assert.deepEqual(first, { type: "play", query: "love", pick: 0 });
  const second = parseFollowUp("il secondo", asked, "riproduci love", now, TZ);
  assert.equal(second.pick, 1);
  const refined = parseFollowUp("quello dei linkin park", asked, "riproduci papercut", now, TZ);
  assert.deepEqual(refined, { type: "play", query: "linkin park" });
});
