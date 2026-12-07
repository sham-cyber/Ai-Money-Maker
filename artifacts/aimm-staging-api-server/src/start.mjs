import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
await import(pathToFileURL(path.join(root, "dist/server.mjs")).href);
