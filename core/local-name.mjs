import dgram from "node:dgram";
import dns from "node:dns";
import http from "node:http";
import os from "node:os";
import { isTailnetIp } from "./tailscale.mjs";

export const HOME_NAME = "aiexandra.it";

export function isHomeName(name) {
  const host = String(name || "").replace(/\.$/, "").toLowerCase();
  return host === HOME_NAME || host === `www.${HOME_NAME}`;
}

export function preferredLanIp() {
  const found = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === "IPv4" && !entry.internal && !entry.address.startsWith("169.254.") && !isTailnetIp(entry.address)) {
        found.push(entry.address);
      }
    }
  }
  return (
    found.find((ip) => ip.startsWith("192.168.")) ||
    found.find((ip) => ip.startsWith("10.")) ||
    found.find((ip) => /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) ||
    found[0] ||
    ""
  );
}

export function readDnsName(buf, start) {
  const labels = [];
  let offset = start;
  let end = start;
  let jumped = false;
  for (let guard = 0; guard < 64 && offset < buf.length; guard += 1) {
    const len = buf[offset];
    if (len === 0) {
      if (!jumped) end = offset + 1;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      if (!jumped) end = offset + 2;
      offset = ((len & 0x3f) << 8) | buf[offset + 1];
      jumped = true;
      continue;
    }
    labels.push(buf.subarray(offset + 1, offset + 1 + len).toString("utf8"));
    offset += 1 + len;
  }
  return { name: labels.join("."), end };
}

export function dnsResponse(query, ipv4) {
  const { end } = readDnsName(query, 12);
  const type = query.readUInt16BE(end);
  const question = query.subarray(12, end + 4);
  const header = Buffer.alloc(12);
  query.copy(header, 0, 0, 2);
  header[2] = 0x81;
  header[3] = 0x80;
  header.writeUInt16BE(1, 4);
  if (type === 1 && ipv4) {
    header.writeUInt16BE(1, 6);
    const answer = Buffer.alloc(16);
    answer.writeUInt16BE(0xc00c, 0);
    answer.writeUInt16BE(1, 2);
    answer.writeUInt16BE(1, 4);
    answer.writeUInt32BE(30, 6);
    answer.writeUInt16BE(4, 10);
    String(ipv4)
      .split(".")
      .forEach((part, index) => answer.writeUInt8(Number(part), 12 + index));
    return Buffer.concat([header, question, answer]);
  }
  return Buffer.concat([header, question]);
}

export function startLocalName(appPort = 47821) {
  const proxy = startProxy(appPort);
  const nameServer = startNameServer();
  return { proxy, nameServer };
}

function startProxy(appPort) {
  const proxy = http.createServer((request, response) => {
    const upstream = http.request(
      {
        hostname: "127.0.0.1",
        port: appPort,
        path: request.url,
        method: request.method,
        headers: request.headers,
      },
      (incoming) => {
        response.writeHead(incoming.statusCode || 502, incoming.headers);
        incoming.pipe(response);
      },
    );
    upstream.on("error", () => {
      if (!response.headersSent) response.statusCode = 502;
      response.end("A.I.exandra non risponde.");
    });
    request.pipe(upstream);
  });
  proxy.on("error", (error) => console.error("[casa] porta 80", error.message));
  proxy.listen(80, "0.0.0.0", () => console.log("[casa] http://aiexandra.it"));
  proxy.unref?.();
  return proxy;
}

function startNameServer() {
  const upstreamAddr = upstreamDns();
  const upstream = dgram.createSocket("udp4");
  const pending = new Map();
  let nextId = 1;
  upstream.on("message", (message) => {
    const key = message.readUInt16BE(0);
    const waiter = pending.get(key);
    if (!waiter) return;
    pending.delete(key);
    message.writeUInt16BE(waiter.id, 0);
    waiter.socket.send(message, waiter.port, waiter.address);
  });
  upstream.on("error", (error) => console.error("[casa] dns upstream", error.message));
  upstream.unref?.();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, waiter] of pending) {
      if (now - waiter.at > 4000) pending.delete(key);
    }
  }, 5000);
  sweep.unref?.();

  const sockets = [];
  for (const address of dnsBindAddresses()) {
    const socket = dgram.createSocket("udp4");
    socket.on("message", (message, rinfo) => {
      if (!allowsDnsClient(rinfo.address) || message.length < 16) return;
      const { name, end } = readDnsName(message, 12);
      if (end + 4 > message.length) return;
      if (isHomeName(name)) {
        const answer = dnsResponse(message, address === "127.0.0.1" ? "127.0.0.1" : address);
        socket.send(answer, rinfo.port, rinfo.address);
        return;
      }
      const key = nextId;
      nextId = (nextId + 1) & 0xffff || 1;
      const copy = Buffer.from(message);
      const id = copy.readUInt16BE(0);
      copy.writeUInt16BE(key, 0);
      pending.set(key, { id, address: rinfo.address, port: rinfo.port, socket, at: Date.now() });
      upstream.send(copy, 53, upstreamAddr);
    });
    socket.on("error", (error) => console.error(`[casa] dns ${address}`, error.message));
    socket.bind(53, address, () => console.log(`[casa] dns ${address} risponde per ${HOME_NAME}`));
    socket.unref?.();
    sockets.push(socket);
  }
  return { sockets, upstream };
}

export function dnsBindAddresses(ipv4s = localIpv4()) {
  const addresses = ["127.0.0.1"];
  const lan = pickLan(ipv4s);
  if (lan) addresses.push(lan);
  for (const ip of ipv4s) {
    if (isTailnetIp(ip)) addresses.push(ip);
  }
  return [...new Set(addresses)];
}

function localIpv4() {
  const found = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === "IPv4" && !entry.internal) found.push(entry.address);
    }
  }
  return found;
}

function upstreamDns() {
  const own = new Set(["127.0.0.1", "::1", preferredLanIp()]);
  const servers = dns.getServers().map((item) => item.replace(/%.+$/, ""));
  return servers.find((item) => item.includes(".") && !own.has(item)) || "1.1.1.1";
}

export function allowsDnsClient(address) {
  return (
    address === "127.0.0.1" ||
    isTailnetIp(address) ||
    address.startsWith("192.168.") ||
    address.startsWith("10.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(address)
  );
}

function pickLan(ipv4s) {
  const found = ipv4s.filter((ip) => !ip.startsWith("169.254.") && !isTailnetIp(ip) && ip !== "127.0.0.1");
  return (
    found.find((ip) => ip.startsWith("192.168.")) ||
    found.find((ip) => ip.startsWith("10.")) ||
    found.find((ip) => /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) ||
    ""
  );
}
