import { writeFile } from "node:fs/promises";
import { z } from "zod/v4";
import { bossCommandSchema, bossViewSchema, bossSearchSchema, bossAnalyzeInputSchema, bossSearchResultSchema, bossAnalysisResultSchema, bossSessionSchema, bossIntakeInputSchema } from "@workspace/aimm-staging-contracts";

const schema = (value: z.ZodType) => z.toJSONSchema(value, { unrepresentable: "any" });
const response = (name: string) => ({ "200": { description: "Success", content: {
  "application/json": { schema: { $ref: `#/components/schemas/${name}` } },
} }, "400": { description: "Invalid input" }, "401": { description: "Private sign-in required" },
"409": { description: "Guardrail blocked the operation" }, "403": { description: "Origin or PIN refused" },
"423": { description: "AI execution disabled or stopped" }, "429": { description: "Request budget exhausted" },
"502": { description: "Provider or output validation failed without retry" } });
const body = (name: string) => ({ required: true, content: {
  "application/json": { schema: { $ref: `#/components/schemas/${name}` } },
} });
const spec = {
  openapi: "3.1.0", info: { title: "PrivateBoss", version: "1.0.0" },
  paths: {
    "/private-boss/session": { get: { operationId: "getPrivateBossSession", responses: response("BossSession") } },
    "/private-boss/workspace": { get: { operationId: "getPrivateBossWorkspace", responses: response("BossWorkspace") } },
    "/private-boss/command": { post: { operationId: "postPrivateBossCommand", requestBody: body("BossCommand"), responses: response("BossWorkspace") } },
    "/private-boss/search": { post: { operationId: "postPrivateBossSearch", requestBody: body("BossSearch"), responses: response("BossSearchResult") } },
    "/private-boss/analyze": { post: { operationId: "postPrivateBossAnalyze", requestBody: body("BossAnalyzeInput"), responses: response("BossAnalysisResult") } },
    "/private-boss/website-intake": { post: { operationId: "postPrivateBossWebsiteIntake", requestBody: body("BossWebsiteIntake"), responses: response("BossWorkspace") } },
  },
  components: { schemas: {
    BossWorkspace: schema(bossViewSchema), BossCommand: schema(bossCommandSchema),
    BossSearch: schema(bossSearchSchema), BossSearchResult: schema(bossSearchResultSchema),
    BossAnalyzeInput: schema(bossAnalyzeInputSchema),
    BossWebsiteIntake: schema(bossIntakeInputSchema),
    BossAnalysisResult: schema(bossAnalysisResultSchema),
    BossSession: schema(bossSessionSchema),
  } },
};
await writeFile(new URL("./openapi.json", import.meta.url), JSON.stringify(spec, null, 2));
