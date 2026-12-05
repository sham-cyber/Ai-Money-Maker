import { installEgressBlock } from "./egress";

installEgressBlock();
// Dynamic imports ensure the egress block precedes all snapshot initialization.
const { default: express } = await import("express");
const { createServer: createVite } = await import("vite");
const { isManualRequest } = await import("./policy");
const { logger } = await import("./snapshot/lib/logger");
const app = express();
const base = "/aimm-staging";
const api = express.Router();
api.use(express.json({ limit: "8mb" }));
api.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  res.set("X-AIMM-Environment", "isolated-staging");
  // Refuse cross-origin browser writes; this is a shared synthetic test desk,
  // not a replacement for production multi-tenant authentication.
  if (req.method !== "GET" && req.headers.origin) {
    try {
      if (new URL(req.headers.origin).host !== req.headers.host) {
        res.status(403).json({ error: "Staging rejects cross-origin writes." });
        return;
      }
    } catch {
      res.status(403).json({ error: "Invalid origin." });
      return;
    }
  }
  (req as any).log = logger;
  next();
});
api.get("/healthz", (_req, res) => res.json({
  status: "ok", environment: "isolated-staging", storage: "local-pglite",
  syntheticIdentity: true, externalServices: "blocked", schedulers: "not-started",
  aiEnabled: false, fraudguardEnabled: false,
  privateBoss: { authentication: "real-clerk-session", sharedTestIdentityAccepted: false,
    aiExecutionApproved: process.env.STAGING_BOSS_AI_EXECUTION_APPROVED === "true",
    externalDelivery: "disabled", draftClock: "local-only-opt-in" },
}));
// Local preparation routes run behind the same no-egress block. No live test
// transport or remote-check endpoint is exposed by this shared synthetic desk.
const { default: fraudGuardPreparation } = await import("./fraudguard-routes");
api.use(fraudGuardPreparation);
// Real sign-in and a separate private table; never the shared test identity.
const { default: privateBoss, startBossDraftClock } = await import("./boss/routes");
api.use(privateBoss);
await startBossDraftClock();
api.use((req, res, next) => {
  if (!isManualRequest(req.method, req.path, req.body)) {
    res.status(423).json({
      error: "Disabled in staging: no AI, credentials, live integrations or external sends. Manual test data only.",
      code: "STAGING_EXTERNAL_DISABLED",
    });
    return;
  }
  next();
});
for (const route of [
  "invoice-followup", "invoice-followup-calls", "invoice-followup-welcome-messages",
  "social-inquiries", "ai-companion", "business-reports",
]) {
  // esbuild must see literal imports for inclusion (see switch below).
  const routers = {
    "invoice-followup": () => import("./snapshot/routes/invoice-followup"),
    "invoice-followup-calls": () => import("./snapshot/routes/invoice-followup-calls"),
    "invoice-followup-welcome-messages": () => import("./snapshot/routes/invoice-followup-welcome-messages"),
    "social-inquiries": () => import("./snapshot/routes/social-inquiries"),
    "ai-companion": () => import("./snapshot/routes/ai-companion"),
    "business-reports": () => import("./snapshot/routes/business-reports"),
  };
  api.use((await routers[route as keyof typeof routers]()).default);
}
api.use((_req, res) => res.status(404).json({ error: "Staging route not available." }));
api.use((err: unknown, _req: unknown, res: any, _next: unknown) => {
  console.error("Staging request failed:", err instanceof Error ? err.message : "Unknown error");
  res.status(500).json({ error: "Staging request failed. No external request was made." });
});
app.use(`${base}/api`, api);
app.use("/api", (_req, res) => res.status(404).json({ error: "Main API is not served by staging." }));
const server = app.listen(Number(process.env.PORT), "0.0.0.0");
const vite = await createVite({
  configFile: new URL("../vite.config.ts", import.meta.url).pathname,
  server: { middlewareMode: true, hmr: { server, path: `${base}/hmr` } },
});
app.use(vite.middlewares);
console.log(`Isolated staging serving ${base}/; external services and schedulers disabled.`);
