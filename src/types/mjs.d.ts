declare module "*.mjs" {
  export function loadCasa(env?: NodeJS.ProcessEnv): {
    router: {
      handle: (text: string) => Promise<{ reply: string; kind: string }>;
    };
    actions: {
      agenda: () => { alarms: unknown[]; events: unknown[]; fired: unknown[] };
      ics: () => string;
      cancelById: (kind: string, id: string) => Promise<{ reply: string; googleEventId?: string }>;
    };
    store: { read: () => { messages: unknown[] }; filePath: string };
  };
  export function isGoogleConnected(env?: NodeJS.ProcessEnv): boolean;
  export function listUpcoming(
    env?: NodeJS.ProcessEnv,
    window?: { timeMin?: Date; timeMax?: Date },
  ): Promise<{ id: string; title: string; at: string }[]>;
  export function deleteGoogleEvent(env: NodeJS.ProcessEnv | undefined, eventId: string): Promise<void>;
  export function googleConfigured(env?: NodeJS.ProcessEnv): boolean;
  export function googleAuthUrl(env: NodeJS.ProcessEnv | undefined, state: string): string;
  export function redirectUri(env?: NodeJS.ProcessEnv): string;
  export function saveGoogleCode(env: NodeJS.ProcessEnv | undefined, code: string): Promise<void>;
  export function lanAddresses(port: string | number): string[];
  export function startWorker(env?: NodeJS.ProcessEnv): void;
  export function ollamaHealthy(env?: NodeJS.ProcessEnv): Promise<{
    ok: boolean;
    model: string;
    pulled?: boolean;
  }>;
}
