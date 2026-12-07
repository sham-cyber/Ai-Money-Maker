import test from "node:test";
import assert from "node:assert/strict";
import { build, transform } from "esbuild";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";

const base = "http://127.0.0.1:22870/aimm-staging/api";
const compile = async (file) => (await build({
  entryPoints: [file], bundle: true, write: false, format: "esm", platform: "node",
})).outputFiles[0].text;

test("server only permits manual writes; integrations and keys fail closed", async () => {
  const policy = await import(`data:text/javascript;base64,${Buffer.from(await compile("src/policy.ts")).toString("base64")}`);
  for (const path of ["/invoice-followup/extract", "/invoice-followup/extract-document",
    "/invoice-followup/extract-audio", "/owner/api-settings/credentials/sie",
    "/webhooks/whatsapp", "/invoice-followup/telegram/connection",
    "/business/reports/1/follow-up", "/new-unknown-feature"]) {
    assert.equal(policy.isManualRequest("POST", path), false, path);
  }
  assert.equal(policy.isManualRequest("PATCH", "/invoice-followup/sie-setting"), false);
  assert.equal(policy.isManualRequest("PATCH", "/invoice-followup/sie-setting", { enabled: true }), false);
  assert.equal(policy.isManualRequest("PATCH", "/invoice-followup/sie-setting", { enabled: false }), true);
  assert.equal(policy.isManualRequest("POST", "/invoice-followup/invoices"), true);
});

test("server blocks fetch and socket connections before any provider can send", async () => {
  const source = await compile("src/egress.mjs");
  const uri = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import net from 'node:net';
    const { installEgressBlock } = await import(${JSON.stringify(uri)});
    installEgressBlock();
    assert.throws(() => fetch('http://127.0.0.1:9'), /STAGING_EXTERNAL_BLOCKED/);
    assert.throws(() => net.createConnection(9, '127.0.0.1'), /STAGING_EXTERNAL_BLOCKED/);
  `], { encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
});

test("browser rewrites Main API URLs and refuses outside requests", async () => {
  const calls = [];
  class XHR { open(...args) { calls.push(args); } }
  const browser = {
    location: { href: "https://example.invalid/aimm-staging/dashboard", origin: "https://example.invalid" },
    fetch: async (...args) => { calls.push(args); return new Response("{}"); },
  };
  const source = await readFile("../aimm-staging/src/staging/network.ts", "utf8");
  const { code } = await transform(source, {
    loader: "ts", format: "iife",
    define: { "import.meta.env.BASE_URL": '"/aimm-staging/"' },
  });
  vm.runInNewContext(code, {
    window: browser, navigator: {}, document: { addEventListener() {} },
    XMLHttpRequest: XHR, URL, Request, Response, Error,
  });
  await browser.fetch("/api/invoice-followup/dashboard");
  assert.equal(calls.at(-1)[0], "/aimm-staging/api/invoice-followup/dashboard");
  await browser.fetch("https://example.invalid/api/business/workspace", { method: "GET" });
  assert.equal(calls.at(-1)[0], "/aimm-staging/api/business/workspace");
  await assert.rejects(browser.fetch("https://example.invalid/api/../owner"), /blocked/);
  await assert.rejects(browser.fetch("https://external.invalid"), /blocked/);
  const xhr = new XHR();
  xhr.open("POST", "/api/invoice-followup/invoices");
  assert.equal(calls.at(-1)[1], "/aimm-staging/api/invoice-followup/invoices");
});

test("running staging reports disabled services and rejects live operations", async () => {
  const status = await (await fetch(`${base}/healthz`)).json();
  assert.equal(status.environment, "isolated-staging");
  assert.equal(status.externalServices, "blocked");
  assert.equal(status.schedulers, "not-started");
  assert.equal(status.aiEnabled, false);
  assert.equal(status.fraudguardEnabled, false);
  for (const [method, route, body] of [
    ["PATCH", "/invoice-followup/sie-setting", { enabled: true }],
    ["POST", "/invoice-followup/extract", { text: "synthetic" }],
    ["PUT", "/owner/api-settings/credentials/sie", {}],
    ["POST", "/webhooks/whatsapp", {}],
    ["POST", "/business/reports/1/follow-up", {}],
  ]) {
    const response = await fetch(`${base}${route}`, {
      method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    assert.equal(response.status, 423, route);
    assert.equal((await response.json()).code, "STAGING_EXTERNAL_DISABLED");
  }
  const escape = await fetch("http://127.0.0.1:22870/api/invoice-followup/dashboard");
  assert.equal(escape.status, 404);
  const safeOff = await fetch(`${base}/invoice-followup/sie-setting`, {
    method: "PATCH", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(safeOff.status, 200, await safeOff.clone().text());
  assert.equal((await safeOff.json()).enabled, false);
});

test("manual test records save and read only through the staging backend", async () => {
  const invoiceNumber = `STAGE-VERIFY-${Date.now()}`;
  const response = await fetch(`${base}/invoice-followup/invoices`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      invoiceNumber, customerName: "Synthetic staging verification",
      invoiceDate: "2026-12-05", sourceChannel: "manual", totalAmount: 42,
    }),
  });
  assert.equal(response.status, 201, await response.clone().text());
  const created = await response.json();
  const reloaded = await (await fetch(`${base}/invoice-followup/invoices/${created.id}`)).json();
  assert.equal(reloaded.invoiceNumber, invoiceNumber);
  assert.equal(reloaded.totalAmount, 42);
  assert.equal(reloaded.status, "draft");
  const cancelled = await fetch(`${base}/invoice-followup/invoices/${created.id}/cancel`, { method: "POST" });
  assert.equal(cancelled.status, 200);
});
