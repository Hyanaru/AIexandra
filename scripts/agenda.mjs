import { createActions } from "../core/actions.mjs";
import { createStore, defaultDataPath } from "../core/store.mjs";

const timeZone = process.env.TZ || "Europe/Rome";
const actions = createActions(createStore(defaultDataPath()), timeZone);
const [command, ...rest] = process.argv.slice(2);

function flag(name) {
  const index = rest.indexOf(name);
  return index >= 0 ? rest[index + 1] || "" : "";
}

const result = await run(command);
console.log(result.reply);
if (!result.ok) process.exitCode = 1;

async function run(name) {
  if (name === "list") {
    const alarms = await actions.listAlarms();
    const events = await actions.listEvents("upcoming");
    return { ok: true, reply: `${alarms.reply}\n\n${events.reply}` };
  }
  if (name === "add-alarm") {
    const at = flag("--at");
    if (!at) return { ok: false, reply: "Manca --at in formato ISO." };
    return { ok: true, ...(await actions.addAlarm({ at, label: flag("--label") || "Sveglia" })) };
  }
  if (name === "add-event") {
    const at = flag("--at");
    const title = flag("--title");
    if (!at || !title) return { ok: false, reply: "Servono --title e --at." };
    return { ok: true, ...(await actions.addEvent({ at, title })) };
  }
  if (name === "cancel-alarm") return { ok: true, ...(await actions.cancelAlarm(flag("--query"))) };
  if (name === "cancel-event") return { ok: true, ...(await actions.cancelEvent(flag("--query"))) };
  return {
    ok: false,
    reply: "Comandi: list | add-alarm --at ISO --label testo | add-event --title testo --at ISO | cancel-alarm --query testo | cancel-event --query testo",
  };
}
