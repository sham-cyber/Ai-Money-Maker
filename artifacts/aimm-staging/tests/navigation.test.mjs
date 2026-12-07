import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const source = (await build({
  entryPoints: ["src/lib/navigation.ts"], bundle: true, write: false,
  format: "esm", platform: "node",
})).outputFiles[0].text;
const { workspaceParent, recoveryHref } = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
const dateSource = (await build({
  entryPoints: ["src/lib/business-date.ts"], bundle: true, write: false,
  format: "esm", platform: "node",
})).outputFiles[0].text;
const { formatBusinessDay } = await import(`data:text/javascript;base64,${Buffer.from(dateSource).toString("base64")}`);

test("Business and department headings accept the actual full ISO API date", () => {
  assert.equal(formatBusinessDay("2026-12-05"), formatBusinessDay("2026-12-05T00:00:00.000Z"));
  assert.match(formatBusinessDay("2026-12-05T00:00:00.000Z"), /December/);
  assert.equal(formatBusinessDay("not-a-date"), "Date unavailable");
  assert.equal(formatBusinessDay("2026-12-05T00:00:00.000ZT12:00:00"), "Date unavailable");
  // A timestamp near UTC midnight is displayed in the correct IST date.
  assert.equal(formatBusinessDay("2026-12-04T20:00:00.000Z"), formatBusinessDay("2026-12-05"));
});

test("Business and every sibling menu page return to the owner overview", () => {
  for (const page of ["/business", "/calls", "/welcome-messages", "/social-inquiries",
    "/companion", "/owner/api-settings", "/settings", "/invoices", "/missing-page"]) {
    assert.deepEqual(workspaceParent(page), { href: "/dashboard", label: "Overview" });
  }
});
test("department and invoice child pages have explicit parent destinations", () => {
  for (const page of ["/business/hr", "/business/sales", "/business/production", "/department/scrap"]) {
    assert.deepEqual(workspaceParent(page), { href: "/business", label: "Business" });
  }
  for (const page of ["/invoices/new", "/invoices/123", "/invoices/123/?tab=edit#details"]) {
    assert.deepEqual(workspaceParent(page), { href: "/invoices", label: "Invoices" });
  }
  assert.equal(workspaceParent("/dashboard"), null);
});
test("root error recovery always stays inside staging even without browser history", () => {
  assert.equal(recoveryHref("/aimm-staging/", "/aimm-staging/business"), "/aimm-staging/dashboard");
  assert.equal(recoveryHref("/aimm-staging/", "/aimm-staging/business/hr"), "/aimm-staging/business");
  assert.equal(recoveryHref("/aimm-staging/", "/aimm-staging/invoices/new"), "/aimm-staging/invoices");
  assert.equal(recoveryHref("/aimm-staging/", "/aimm-staging/dashboard"), "/aimm-staging/dashboard");
});
