import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const port = "3111";
const baseUrl = `http://127.0.0.1:${port}`;
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", port],
  {
    cwd: process.cwd(),
    env: {
      ...process.env,
      STELLAR_NETWORK: "public",
      PAYMENTS_ENABLED: "false",
      RPTLN_WALLET: "GAGJH72X5HXWTUBPDBLAY2H5EHYOWZJVVKTFRTREODAS44N4EI3UUDVI",
      CANIBUS_WALLET: "GA2WZSDGZZETJQ4GSM4OHFKTYC7ZIS5JE227QMBNH3YL24DU2MGQ2WR5",
      PHAZE_WALLET: "GAZEKR2TL5LSJ2R2DGEPCF4OUBKPGGPVIOD2BLHXMQXXMURN6JBQO6SQ",
      SHAN_WALLET: "GA2ZTYJZVFLQ7XY3T7QRXGSGNEG46DG3TKSYL7JKGXOTJEVBHNFIPJWS",
      COREPHORE_WALLET: "GAERT6JAYBF2RKO2SV4BOPH7NOTBV533UWNSXRTBJPJEXC4ZATULZIZX",
    },
    stdio: ["ignore", "pipe", "pipe"],
  }
);

async function waitForServer() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/api/distribute`);
      if (response.ok) return;
    } catch {
      // The process is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("The production server did not become ready.");
}

try {
  await waitForServer();

  const statusResponse = await fetch(`${baseUrl}/api/distribute`);
  const status = await statusResponse.json();
  assert.equal(statusResponse.status, 200);
  assert.equal(status.paymentsEnabled, false);
  assert.equal(status.network, "public");

  const previewResponse = await fetch(`${baseUrl}/api/distribute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "preview", amount: "5" }),
  });
  const preview = await previewResponse.json();
  assert.equal(previewResponse.status, 200);
  assert.equal(preview.preview.amount, "5.0000000");
  assert.deepEqual(
    preview.preview.shares.map((share) => share.amount),
    ["1.0625000", "1.0625000", "1.0625000", "1.0625000", "0.7500000"]
  );

  const blockedResponse = await fetch(`${baseUrl}/api/distribute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "submit", amount: "5", confirm: true }),
  });
  const blocked = await blockedResponse.json();
  assert.equal(blockedResponse.status, 503);
  assert.equal(blocked.code, "ACCESS_NOT_CONFIGURED");

  console.log("Smoke test passed: preview is exact and payment submission is safely blocked.");
} finally {
  server.kill("SIGTERM");
}
