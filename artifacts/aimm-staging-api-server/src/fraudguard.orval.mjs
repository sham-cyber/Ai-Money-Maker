import path from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const input = { target: path.join(root, "src/fraudguard.openapi.yaml") };
export default {
  stagingClient: {
    input,
    output: {
      client: "fetch", mode: "single",
      target: path.join(root, "../aimm-staging/src/staging/generated/fraudguard.ts"),
      baseUrl: "/aimm-staging/api",
      override: { fetch: { includeHttpResponseReturnType: false } },
    },
  },
  stagingZod: {
    input,
    output: {
      client: "zod", mode: "single",
      target: path.join(root, "../../lib/aimm-staging-contracts/src/fraudguard.ts"),
      override: { zod: { version: 4 } },
    },
  },
};
