import path from "node:path";
import { fileURLToPath } from "node:url";
import { installEgressBlock } from "../../aimm-staging-api-server/src/egress.mjs";

installEgressBlock({
  allowLocalApiPort: Number(process.env.AIMM_STAGING_API_PORT || "22871"),
});

const { createServer } = await import("vite");
const frontendRoot = fileURLToPath(new URL("../", import.meta.url));
const server = await createServer({
  configFile: path.join(frontendRoot, "vite.config.ts"),
});

await server.listen();
server.printUrls();

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    void server.close().finally(() => process.exit(0));
  });
}
