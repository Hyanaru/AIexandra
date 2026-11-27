import assert from "node:assert/strict";
import test from "node:test";
import { allowsDnsClient, dnsBindAddresses, dnsResponse, isHomeName, readDnsName } from "./local-name.mjs";

function queryFor(name) {
  const labels = Buffer.concat(
    name.split(".").map((label) => Buffer.concat([Buffer.from([label.length]), Buffer.from(label)])),
  );
  const question = Buffer.concat([labels, Buffer.from([0, 0, 1, 0, 1])]);
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0x1234, 0);
  header.writeUInt16BE(1, 4);
  return Buffer.concat([header, question]);
}

test("aiexandra.it è il nome di casa, con e senza www", () => {
  assert.equal(isHomeName("aiexandra.it"), true);
  assert.equal(isHomeName("www.aiexandra.it."), true);
  assert.equal(isHomeName("example.it"), false);
});

test("la risposta DNS punta all'indirizzo del PC", () => {
  const query = queryFor("aiexandra.it");
  assert.equal(readDnsName(query, 12).name, "aiexandra.it");
  const answer = dnsResponse(query, "192.168.1.190");
  assert.equal(answer.readUInt16BE(0), 0x1234);
  assert.equal(answer[answer.length - 4], 192);
  assert.equal(answer[answer.length - 1], 190);
});

test("il DNS di casa ascolta anche l'indirizzo Tailscale", () => {
  assert.deepEqual(dnsBindAddresses(["192.168.1.190", "100.112.119.47", "169.254.1.1"]), [
    "127.0.0.1",
    "192.168.1.190",
    "100.112.119.47",
  ]);
  assert.equal(allowsDnsClient("100.112.119.47"), true);
  assert.equal(allowsDnsClient("8.8.8.8"), false);
});
