const WEEKDAYS = {
  domenica: 0,
  lunedi: 1,
  martedi: 2,
  mercoledi: 3,
  giovedi: 4,
  venerdi: 5,
  sabato: 6,
};

export function normalize(input) {
  return String(input ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[“”«»]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export function zonedParts(date, timeZone) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = Object.fromEntries(
    fmt
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: parts.weekday,
  };
}

export function zonedToDate(year, month, day, hour, minute, timeZone) {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const seen = zonedParts(new Date(utcGuess), timeZone);
  const seenUtc = Date.UTC(
    seen.year,
    seen.month - 1,
    seen.day,
    seen.hour,
    seen.minute,
    seen.second,
  );
  return new Date(utcGuess - (seenUtc - utcGuess));
}

export function addDays(date, days, timeZone) {
  const parts = zonedParts(date, timeZone);
  return zonedToDate(
    parts.year,
    parts.month,
    parts.day + days,
    parts.hour,
    parts.minute,
    timeZone,
  );
}

export function atTime(date, hour, minute, timeZone) {
  const parts = zonedParts(date, timeZone);
  return zonedToDate(parts.year, parts.month, parts.day, hour, minute, timeZone);
}

export function weekdayIndex(name) {
  return WEEKDAYS[name] ?? null;
}

const WEEKDAY_INDEX = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function nextWeekday(now, target, timeZone) {
  const current = WEEKDAY_INDEX[zonedParts(now, timeZone).weekday];
  let delta = (target - current + 7) % 7;
  if (delta === 0) delta = 7;
  return addDays(now, delta, timeZone);
}

export function formatWhen(date, timeZone) {
  return new Intl.DateTimeFormat("it-IT", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatClock(date, timeZone) {
  return new Intl.DateTimeFormat("it-IT", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function applyMeridiem(hour, hint) {
  if (!hint) return hour;
  if (hint === "di mattina") return hour % 24;
  if (hour >= 12) return hour;
  return hour + 12;
}

export function extractWhen(text, now, timeZone) {
  const relative = text.match(
    /\btra\s+(\d+)\s+(minuti|minuto|min|ore|ora|giorni|giorno)\b/,
  );
  if (relative) {
    const amount = Number(relative[1]);
    const unit = relative[2];
    const at = new Date(now.getTime());
    if (unit.startsWith("min")) at.setTime(at.getTime() + amount * 60_000);
    else if (unit.startsWith("or")) at.setTime(at.getTime() + amount * 3_600_000);
    else at.setTime(addDays(now, amount, timeZone).getTime());
    return { at, phrases: [relative[0]] };
  }

  const clock =
    text.match(
      /\b(?:alle|ore|per le(?:\s+ore)?|verso le)\s+(\d{1,2})(?:[:.](\d{2}))?(?:\s+(di sera|del pomeriggio|di mattina|di notte))?\b/,
    ) ||
    text.match(/^(\d{1,2})[:.](\d{2})(?:\s+(di sera|del pomeriggio|di mattina|di notte))?$/) ||
    text.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!clock) return null;

  let hour = Number(clock[1]);
  const minute = clock[2] ? Number(clock[2]) : 0;
  if (hour > 23 || minute > 59) return null;
  hour = applyMeridiem(hour, clock[3]);
  if (hour > 23) return null;

  const phrases = [clock[0]];
  let base = now;
  const dayWord = text.match(
    /\b(oggi|domani|dopodomani|lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica)\b/,
  );
  if (dayWord) {
    phrases.push(dayWord[0]);
    if (dayWord[1] === "oggi") base = now;
    else if (dayWord[1] === "domani") base = addDays(now, 1, timeZone);
    else if (dayWord[1] === "dopodomani") base = addDays(now, 2, timeZone);
    else {
      const target = weekdayIndex(dayWord[1]);
      const current = WEEKDAY_INDEX[zonedParts(now, timeZone).weekday];
      let delta = (target - current + 7) % 7;
      base = addDays(now, delta, timeZone);
    }
  }

  let at = atTime(base, hour, minute, timeZone);
  if (at.getTime() <= now.getTime() + 30_000) {
    if (!dayWord) at = atTime(addDays(now, 1, timeZone), hour, minute, timeZone);
    else if (dayWord[1] !== "oggi" && dayWord[1] !== "domani" && dayWord[1] !== "dopodomani") {
      at = atTime(addDays(base, 7, timeZone), hour, minute, timeZone);
    }
  }
  return { at, phrases };
}
