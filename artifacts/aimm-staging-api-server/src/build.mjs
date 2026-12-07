import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
await mkdir(path.join(root, "dist"), { recursive: true });
await build({
  entryPoints: [path.join(root, "src/schema/index.ts")],
  outfile: path.join(root, "dist/schema-build.mjs"),
  platform: "node", format: "esm", bundle: true, packages: "external",
});
// Generate a fresh schema only for embedded staging storage, never Main's DB.
const schema = await import(pathToFileURL(path.join(root, "dist/schema-build.mjs")).href);
const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
const sql = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema));
await writeFile(path.join(root, "dist/schema.sql"), sql.join("\n"));
// Build the locked operator tool but NEVER execute/import it in the server.
await build({
  entryPoints: [path.join(root, "src/fraudguard-operator.ts")],
  outfile: path.join(root, "dist/fraudguard-operator.mjs"),
  platform: "node", format: "esm", bundle: true, packages: "external",
});
await build({
  entryPoints: [path.join(root, "src/main.ts")],
  outfile: path.join(root, "dist/server.mjs"),
  platform: "node", format: "esm", bundle: true, packages: "external",
  alias: {
    "@workspace/db": path.join(root, "src/db.ts"),
    "@clerk/express": path.join(root, "src/test-identity.ts"),
    "@workspace/api-zod": path.resolve(root, "../../lib/api-zod/src/index.ts"),
    "@workspace/aimm-staging-contracts": path.resolve(
      root,
      "../../lib/aimm-staging-contracts/src/index.ts",
    ),
    "@workspace/fraudguard-sdk": path.resolve(root, "../../lib/fraudguard-sdk/src/index.ts"),
  },
});
