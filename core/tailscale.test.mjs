import assert from "node:assert/strict";
import test from "node:test";
import { isTailnetIp, parseTailscaleStatus, servePointsAt, tailnetUrl } from "./tailscale.mjs";

test("legge nome e indirizzo Tailscale", () => {
  const status = parseTailscaleStatus({
    BackendState: "Running",
    AuthURL: "",
    Self: {
      DNSName: "portatile.tailnet.ts.net.",
      TailscaleIPs: ["100.80.1.2", "fd7a:115c:a1e0::1"],
    },
  });
  assert.equal(status.online, true);
  assert.equal(status.dnsName, "portatile.tailnet.ts.net");
  assert.equal(status.ip, "100.80.1.2");
  assert.equal(tailnetUrl(status), "https://portatile.tailnet.ts.net");
});

test("senza accesso non inventa un indirizzo", () => {
  const status = parseTailscaleStatus({
    BackendState: "NeedsLogin",
    AuthURL: "https://login.tailscale.com/a/abc",
    Self: null,
  });
  assert.equal(status.online, false);
  assert.equal(status.authUrl, "https://login.tailscale.com/a/abc");
  assert.equal(tailnetUrl(status), "");
});

test("riconosce la dashboard già pubblicata sulla porta", () => {
  assert.equal(servePointsAt('{"Proxy":"http://127.0.0.1:47821"}', 47821), true);
  assert.equal(servePointsAt('{"Proxy":"http://127.0.0.1:3000"}', 47821), false);
  assert.equal(isTailnetIp("100.64.0.1"), true);
  assert.equal(isTailnetIp("192.168.1.190"), false);
});
