declare module "*.mjs" {
  export function loadCasa(env?: NodeJS.ProcessEnv): {
    router: {
      handle: (text: string) => Promise<{ reply: string; kind: string }>;
    };
    actions: {
      agenda: () => { alarms: unknown[]; events: unknown[]; fired: unknown[] };
      ics: () => string;
      cancelById: (kind: string, id: string) => Promise<{ reply: string }>;
    };
    store: { read: () => { messages: unknown[] }; filePath: string };
  };
  export function lanAddresses(port: string | number): string[];
  export function startWorker(env?: NodeJS.ProcessEnv): void;
  export function ollamaHealthy(env?: NodeJS.ProcessEnv): Promise<{
    ok: boolean;
    model: string;
    pulled?: boolean;
  }>;
}
