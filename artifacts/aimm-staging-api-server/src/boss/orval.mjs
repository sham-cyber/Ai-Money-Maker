import path from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
export default {
  privateBoss: {
    input: { target: path.join(root, "src/boss/openapi.json") },
    output: { client: "fetch", mode: "single", target: path.join(root, "../aimm-staging/src/private-boss/generated/api.ts"),
      baseUrl: "/aimm-staging/api", override: { fetch: { includeHttpResponseReturnType: false } } },
  },
};
