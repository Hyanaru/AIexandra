import fs from "node:fs";
import path from "node:path";

const MAX_MESSAGES = 40;

function empty() {
  return { alarms: [], events: [], messages: [] };
}

const stores = new Map();

export function createStore(filePath) {
  const existing = stores.get(filePath);
  if (existing) return existing;
  let chain = Promise.resolve();

  function read() {
    try {
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw);
      return {
        alarms: Array.isArray(parsed.alarms) ? parsed.alarms : [],
        events: Array.isArray(parsed.events) ? parsed.events : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      };
    } catch {
      return empty();
    }
  }

  function write(data) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const temporary = `${filePath}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(data, null, 2));
    fs.renameSync(temporary, filePath);
  }

  function update(mutator) {
    const run = chain.then(() => {
      const data = read();
      const result = mutator(data);
      write(data);
      return result;
    });
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  const api = {
    filePath,
    read,
    update,
    async addMessage(role, text) {
      await update((data) => {
        data.messages.push({
          id: crypto.randomUUID(),
          role,
          text,
          at: new Date().toISOString(),
        });
        data.messages = data.messages.slice(-MAX_MESSAGES);
      });
    },
  };
  stores.set(filePath, api);
  return api;
}

export function defaultDataPath(env = process.env) {
  if (env.AIEXANDRA_DATA_PATH) return env.AIEXANDRA_DATA_PATH;
  if (env.CASA_DATA_PATH) return env.CASA_DATA_PATH;
  const filePath = path.join(process.cwd(), "data", "aiexandra.json");
  const previous = path.join(process.cwd(), "data", "casa.json");
  if (!fs.existsSync(filePath) && fs.existsSync(previous)) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.renameSync(previous, filePath);
  }
  return filePath;
}
