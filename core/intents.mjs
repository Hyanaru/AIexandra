import { extractWhen, normalize } from "./time.mjs";

export function parseFollowUp(input, previousAssistant, previousUser, now = new Date(), timeZone = "Europe/Rome") {
  const pending = pendingKind(previousAssistant);
  if (!pending) return null;
  const text = normalize(input);
  if (pending === "video") return parseVideoChoice(text, previousUser);
  const when = extractWhen(text, now, timeZone);
  if (!when) return null;
  if (pending === "alarm") {
    return { type: "add_alarm", at: when.at.toISOString(), label: "Sveglia" };
  }
  const previous = normalize(previousUser || "");
  const title = eventTitle(previous, []) || "Evento";
  return { type: "add_event", at: when.at.toISOString(), title, guests: emailsIn(previous) };
}

function pendingKind(previousAssistant) {
  const text = normalize(previousAssistant);
  if (!text) return null;
  if (text.startsWith("quale video")) return "video";
  if (text.startsWith("a che ora e l'evento") || text.startsWith("a che ora e l evento")) return "event";
  if (text.startsWith("a che ora")) return "alarm";
  return null;
}

function parseVideoChoice(text, previousUser) {
  const index = videoIndex(text);
  if (index != null) {
    const previous = parsePlay(normalize(previousUser || ""));
    if (!previous || previous.type !== "play") return { type: "need_track" };
    return { type: "play", query: previous.query, pick: index };
  }
  const query = text.replace(/^(?:quello|quella)\s+(?:di|dei|delle|del|della|degli)\s+/, "").trim();
  return parsePlay(`riproduci ${query}`);
}

function videoIndex(text) {
  if (/^(?:1|il primo|la prima|primo|prima)$/.test(text)) return 0;
  if (/^(?:2|il secondo|la seconda|secondo|seconda)$/.test(text)) return 1;
  if (/^(?:3|il terzo|la terza|terzo|terza)$/.test(text)) return 2;
  return null;
}

const LEAD =
  /^(?:per favore[, ]+|puoi |vorrei |mi )?(?:(?:imposta|crea|metti|aggiungi|programma|fissa|segna|inserisci)\s+(?:una |un |l'|il |lo )?)?/;

export function parseIntent(input, now = new Date(), timeZone = "Europe/Rome") {
  const raw = String(input ?? "").trim();
  const text = normalize(raw);
  if (!text) return { type: "chat", text: raw };

  const send = parseSend(text);
  if (send) return send;

  if (isListAlarms(text)) return { type: "list_alarms" };
  if (isListEvents(text)) return { type: "list_events", scope: eventScope(text) };

  const cancelAlarm = text.match(
    /^(?:cancella|elimina|togli|disattiva)\s+(?:la |l')?sveglia(?:\s+(?:delle|della|di|alle))?\s+(.+)$/,
  );
  if (cancelAlarm) return { type: "cancel_alarm", query: cleanupQuery(cancelAlarm[1]) };

  const cancelEvent = text.match(
    /^(?:cancella|elimina|togli)\s+(?:l'|il |lo )?(?:evento|appuntamento)\s+(.+)$/,
  );
  if (cancelEvent) return { type: "cancel_event", query: cleanupQuery(cancelEvent[1]) };

  if (isAlarmCommand(text) && !isEventCommand(text)) {
    const when = extractWhen(text, now, timeZone);
    if (!when) return { type: "need_time", kind: "alarm" };
    return {
      type: "add_alarm",
      at: when.at.toISOString(),
      label: alarmLabel(text, when.phrases),
    };
  }

  if (isEventCommand(text)) {
    const guests = emailsIn(text);
    const cleaned = withoutInvite(text);
    const when = extractWhen(cleaned, now, timeZone);
    if (!when) return { type: "need_time", kind: "event", guests };
    const quoted = String(raw).match(/["“”«»']([^"“”«»']{1,120})["“”«»']/);
    const title = (quoted?.[1] || eventTitle(cleaned, when.phrases)).trim();
    if (!title) return { type: "need_title" };
    return { type: "add_event", at: when.at.toISOString(), title, guests };
  }

  const note = parseNote(text, raw);
  if (note) return note;

  const pause = parsePause(text);
  if (pause) return pause;

  const resume = parseResume(text);
  if (resume) return resume;

  const play = parsePlay(text);
  if (play) return play;

  return { type: "chat", text: raw };
}

function parseNote(text, raw) {
  if (/^(?:cosa ricordi|che cosa ricordi|mostra le note|elenco note)\b/.test(text)) return { type: "list_notes" };
  const read = text.match(/^(?:leggi|apri) (?:la )?nota (.+)$/);
  if (read) return { type: "read_note", title: read[1].replace(/\.md$/, "").trim() };

  const source = String(raw || "").trim();
  const remember = source.match(/^(?:per favore[, ]+|puoi )?(?:ricorda(?:ti)?|memorizza|annota|segna che)\s+(?:che\s+)?([\s\S]+)$/i);
  if (remember && !/^(?:una |la )?nota\b/i.test(remember[1])) {
    return { type: "save_note", title: "", body: remember[1].trim() };
  }

  if (/^(?:scrivi|salva|crea) (?:una |la )?nota\b/.test(text)) {
    const quoted = source.match(/["“”«»']([^"“”«»']{1,80})["“”«»']/);
    if (quoted) {
      const after = source.slice(source.indexOf(quoted[0]) + quoted[0].length).replace(/^[\s:–-]+/, "").trim();
      if (!after) return { type: "need_note" };
      return { type: "save_note", title: quoted[1].trim(), body: after };
    }
    const rest = source.replace(/^(?:scrivi|salva|crea)\s+(?:una\s+|la\s+)?nota(?:\s+chiamata|\s+dal titolo|\s+intitolata)?\s+/i, "");
    const parts = rest.split(/\s*:\s+/);
    if (parts.length < 2 || !parts[0].trim() || !parts[1].trim()) return { type: "need_note" };
    return { type: "save_note", title: parts[0].trim(), body: parts.slice(1).join(": ").trim() };
  }
  return null;
}

const VAGUE_TRACK = new Set(["musica", "canzone", "canzoni", "brano", "video", "qualcosa", "youtube", "song", "music"]);

const PAUSE_LEAD = /^(?:per favore[, ]+|puoi |vorrei |mi )+/;
const PAUSE_VERB =
  /^(?:metti(?:la|lo)?(?:\s+in)?\s+pausa|mettere\s+in\s+pausa|pausa|pause|ferma(?:la|lo)?|fermare|stoppa(?:la|lo)?|stoppare|stop|interrompi|interrompere|basta)\b\s*(.*)$/;
const PAUSE_BARE =
  /^(?:metti(?:la|lo)?(?:\s+in)?\s+pausa|mettere\s+in\s+pausa|pausa|pause|ferma(?:la|lo)?|fermare|stoppa(?:la|lo)?|stoppare|stop|interrompi|interrompere)$/;
const PAUSE_FILLER = new Set([
  "la",
  "il",
  "lo",
  "l",
  "un",
  "una",
  "questa",
  "questo",
  "di",
  "su",
  "in",
  "per",
  "favore",
  "adesso",
  "ora",
  "subito",
  "the",
  "musica",
  "canzone",
  "canzoni",
  "brano",
  "video",
  "youtube",
  "yt",
  "audio",
  "player",
  "riproduzione",
  "tutto",
  "tutta",
  "suonare",
  "riprodurre",
  "ascoltare",
  "music",
  "song",
]);
const PAUSE_TOPIC = new Set([
  "musica",
  "canzone",
  "canzoni",
  "brano",
  "video",
  "youtube",
  "yt",
  "audio",
  "player",
  "riproduzione",
  "tutto",
  "tutta",
  "suonare",
  "riprodurre",
  "ascoltare",
  "music",
  "song",
]);

const RESUME_LEAD = /^(?:per favore[, ]+|puoi |vorrei |fammi |mi )+/;
const RESUME_VERB =
  /^(?:(?:fammi sentire|riproduci|suona|ascolta|play)\s+(?:ancora|di nuovo|again)|riprendi(?:la|lo)?|riprendere|continua(?:la|lo)?|continuare|(?:falla|fallo|farla|farlo|fai|far)\s+ripartire|riparti(?:re)?|togli(?:\s+la)?\s+pausa|leva(?:\s+la)?\s+pausa|rimetti(?:la|lo)?)\b\s*(.*)$/;
const RESUME_BARE =
  /^(?:riprendi(?:la|lo)?|riprendere|(?:falla|fallo|farla|farlo|fai|far)\s+ripartire|riparti(?:re)?|togli(?:\s+la)?\s+pausa|leva(?:\s+la)?\s+pausa|rimetti(?:la|lo)?)$/;

function parseResume(text) {
  const rest = text.replace(RESUME_LEAD, "").trim();
  const match = rest.match(RESUME_VERB);
  if (!match) return null;
  const tail = match[1].replace(/'/g, " ").replace(/\s+/g, " ").trim();
  if (/\b(?:sveglia|evento|appuntamento|nota|messaggio|telegram|whatsapp)\b/.test(tail)) return null;
  const words = tail ? tail.split(" ") : [];
  if (words.some((word) => !PAUSE_FILLER.has(word))) return null;
  const verb = rest.slice(0, rest.length - match[1].length).trim();
  const again = /^(?:fammi sentire|riproduci|suona|ascolta|play)\s+(?:ancora|di nuovo|again)$/.test(verb);
  const bare = RESUME_BARE.test(verb);
  const aboutMedia = words.some((word) => PAUSE_TOPIC.has(word));
  if (!bare && !again && !aboutMedia) return null;
  return { type: "resume_media" };
}

function parsePause(text) {
  const rest = text.replace(PAUSE_LEAD, "").trim();
  const match = rest.match(PAUSE_VERB);
  if (!match) return null;
  const tail = match[1].replace(/'/g, " ").replace(/\s+/g, " ").trim();
  if (/\b(?:sveglia|evento|appuntamento|nota|messaggio|telegram|whatsapp)\b/.test(tail)) return null;
  const words = tail ? tail.split(" ") : [];
  if (words.some((word) => !PAUSE_FILLER.has(word))) return null;
  const verb = rest.slice(0, rest.length - match[1].length).trim();
  const bare = PAUSE_BARE.test(verb);
  const aboutMedia = words.some((word) => PAUSE_TOPIC.has(word));
  if (!bare && !aboutMedia) return null;
  return { type: "pause_media" };
}

function parsePlay(text) {
  const match = text.match(
    /^(?:per favore[, ]+|puoi |vorrei |mi )?(?:fammi sentire|riproduci|suona|ascolta|play)\b\s*(.*)$/,
  );
  if (!match) return null;
  let query = match[1].replace(/^(?:(?:su youtube|su yt|la|il|lo|un|una|canzone|brano|video|di)\s+)+/, "").trim();
  query = query.replace(/^["']+|["']+$/g, "").trim();
  if (!query || isVagueTrack(query)) return { type: "need_track" };
  return { type: "play", query };
}

function isVagueTrack(query) {
  const words = query.split(/\s+/).filter(Boolean);
  return words.every((word) => VAGUE_TRACK.has(word));
}

function parseSend(text) {
  const match = text.match(
    /^(?:per favore[, ]+|puoi )?(?:manda(?:re)?|invia(?:re)?|scrivi|messaggia(?:re)?)\s+(?:un |il )?messaggio\s+(?:su |via )?(whatsapp|whats app|wa|telegram|tg)\s+(?:a\s+)?(.+)$/,
  );
  const short = text.match(
    /^(?:per favore[, ]+|puoi )?(?:manda(?:re)?|invia(?:re)?|scrivi|messaggia(?:re)?)\s+(?:un |il |su |via )*(whatsapp|whats app|wa|telegram|tg)\s+(?:a\s+)?(.+)$/,
  );
  const found = match || short;
  if (!found) return null;
  const channel = found[1].startsWith("w") || found[1] === "wa" ? "whatsapp" : "telegram";
  const rest = found[2].trim();
  const split = rest.split(/\s+(?:dicendo|con testo|testo)\s+|:\s+| - /);
  if (split.length < 2) {
    return { type: "need_message", channel };
  }
  const target = split[0].trim();
  const message = split.slice(1).join(": ").trim();
  if (!message) return { type: "need_message", channel };
  return { type: "send", channel, target, message };
}

function isListAlarms(text) {
  return /^(?:che |quali |mostra |elenco |lista )?(?:le )?sveglie\b/.test(text);
}

function isListEvents(text) {
  return (
    /^(?:cosa|che cosa|che) ho\b/.test(text) ||
    /^(?:mostra|elenco|lista)\s+(?:gli |l')?(?:eventi|agenda|calendario)\b/.test(text) ||
    /^(?:agenda|calendario|eventi)\b/.test(text)
  );
}

function eventScope(text) {
  if (text.includes("dopodomani")) return "day-after";
  if (text.includes("domani")) return "tomorrow";
  if (text.includes("oggi")) return "today";
  if (/^(?:agenda|calendario|eventi)\b/.test(text) && !text.includes("tutti")) return "upcoming";
  return "upcoming";
}

function isAlarmCommand(text) {
  return /^(?:per favore[, ]+|puoi |vorrei )?(?:(?:imposta|crea|metti|aggiungi|programma|fissa)\s+(?:una |un )?)?(?:sveglia|svegliami|allarme|ricordami)\b/.test(
    text,
  );
}

function isEventCommand(text) {
  return /^(?:per favore[, ]+|puoi |vorrei )?(?:(?:aggiungi|crea|metti|inserisci|fissa|segna|programma|imposta)\b.{0,48}\b(?:evento|appuntamento|calendario|agenda)\b|(?:un |una )?(?:evento|appuntamento)\b)/.test(
    text,
  );
}

function alarmLabel(text, phrases) {
  let rest = stripPhrases(text, phrases).replace(LEAD, "").trim();
  rest = rest.replace(/^(?:sveglia|svegliami|allarme|ricordami)\b/, "").trim();
  rest = rest.replace(/^(?:per|di|che)\s+/, "").trim();
  rest = rest.replace(/^(?:per|di|che)$/, "").trim();
  rest = rest.replace(/^(?:la|il|lo|l')\s*/, "").trim();
  rest = rest.replace(/^[,:\- ]+|[,:\- ]+$/g, "").trim();
  return rest || "Sveglia";
}

function emailsIn(text) {
  return [...String(text).matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g)].map((match) => match[0]);
}

function withoutInvite(text) {
  return String(text)
    .replace(
      /\b(?:e\s+)?(?:manda(?:lo|la)?|invia(?:lo|la)?|spedisci(?:lo|la)?|giralo|condividilo)\s+(?:l'invito\s+|un invito\s+)?(?:a|via mail a|per mail a|via email a)\s+[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g,
      " ",
    )
    .replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function eventTitle(text, phrases) {
  let rest = stripPhrases(withoutInvite(text), phrases);
  rest = rest.replace(LEAD, "");
  rest = rest.replace(/^(?:in calendario|in agenda|sul calendario|sull'agenda)\b/, "");
  rest = rest.replace(/^(?:un |una )?(?:evento|appuntamento)\b/, "");
  rest = rest.replace(/\b(?:in calendario|in agenda|sul calendario)\b/g, "");
  rest = rest.replace(/^(?:chiamato|dal titolo|di)\s+/, "");
  rest = rest.trim();
  rest = rest.replace(/^(?:per\s+)?(?:la|il|lo|l')\s+/, "");
  rest = rest.replace(/^per\s+/, "");
  rest = rest.replace(/^["“”«»']+|["“”«»']+$/g, "");
  rest = rest.replace(/^[,:\- ]+|[,:\- ]+$/g, "").replace(/\s+/g, " ").trim();
  return rest;
}

function stripPhrases(text, phrases) {
  let rest = text;
  for (const phrase of phrases) rest = rest.replace(phrase, " ");
  return rest.replace(/\s+/g, " ").trim();
}

function cleanupQuery(query) {
  return query.replace(/^(?:delle|della|di|alle)\s+/, "").trim();
}
