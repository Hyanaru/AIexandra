import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const WINDOWS_CANDIDATES = [
  "C:\\Program Files\\Tailscale\\tailscale.exe",
  "C:\\Program Files (x86)\\Tailscale\\tailscale.exe",
];

export function tailscaleExecutable(env = process.env) {
  const fromEnv = String(env.TAILSCALE_BIN || "").trim();
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  return WINDOWS_CANDIDATES.find((candidate) => existsSync(candidate)) || "tailscale";
}

export function isTailnetIp(ip) {
  const parts = String(ip).split(".").map((part) => Number(part));
  return parts.length === 4 && parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127;
}

export function parseTailscaleStatus(raw) {
  const data = typeof raw === "string" ? JSON.parse(raw) : raw || {};
  const self = data.Self || {};
  const dnsName = String(self.DNSName || "").replace(/\.$/, "");
  const ips = (Array.isArray(self.TailscaleIPs) ? self.TailscaleIPs : []).filter(
    (ip) => /^\d{1,3}(\.\d{1,3}){3}$/.test(ip),
  );
  const state = String(data.BackendState || "");
  return {
    state,
    online: state === "Running" && Boolean(dnsName || ips.length),
    dnsName,
    ip: ips.find((ip) => isTailnetIp(ip)) || ips[0] || "",
    authUrl: String(data.AuthURL || ""),
  };
}

export function servePointsAt(raw, port) {
  const text = typeof raw === "string" ? raw : JSON.stringify(raw || {});
  return text.includes(`127.0.0.1:${port}`) || text.includes(`localhost:${port}`);
}

export function tailnetUrl(status) {
  if (!status?.online || !status.dnsName) return "";
  return `https://${status.dnsName}`;
}

async function tailscale(args, env) {
  const { stdout } = await execFileAsync(tailscaleExecutable(env), args, {
    timeout: 20000,
    windowsHide: true,
    maxBuffer: 1024 * 1024,
  });
  return String(stdout || "");
}

let cache = { at: 0, port: "", value: emptyInfo() };

function emptyInfo() {
  return { state: "missing", online: false, dnsName: "", ip: "", authUrl: "", url: "" };
}

export async function tailscaleInfo(port, env = process.env) {
  const key = String(port);
  if (cache.port === key && Date.now() - cache.at < 15000) return cache.value;
  const value = await loadTailscale(port, env, true);
  cache = { at: Date.now(), port: key, value };
  return value;
}

export async function publishTailscale(port, env = process.env) {
  const value = await loadTailscale(port, env, true);
  cache = { at: Date.now(), port: String(port), value };
  return value;
}

async function loadTailscale(port, env, publish) {
  let status;
  try {
    status = parseTailscaleStatus(await tailscale(["status", "--json"], env));
  } catch {
    return emptyInfo();
  }
  if (!status.online) return { ...status, url: "" };
  if (publish) {
    try {
      const current = await tailscale(["serve", "status", "--json"], env);
      if (!servePointsAt(current, port)) {
        await tailscale(["serve", "--bg", String(port)], env);
      }
    } catch (error) {
      const detail = String(error?.stderr || error?.stdout || error?.message || "");
      const link = detail.match(/https:\/\/\S+/)?.[0] || "";
      if (link) status.authUrl = link;
    }
  }
  return { ...status, url: tailnetUrl(status) };
}
