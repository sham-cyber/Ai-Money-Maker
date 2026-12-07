import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getPrivateBossWorkspace, postPrivateBossCommand, postPrivateBossSearch,
  postPrivateBossAnalyze,
  postPrivateBossWebsiteIntake,
} from "./generated/api";
import {
  bossViewSchema, bossSearchResultSchema, bossAnalysisResultSchema, type BossCommand,
} from "@workspace/aimm-staging-contracts";

function safe<T>(value: unknown, parse: (value: unknown) => T): T {
  if (value && typeof value === "object" && "error" in value && typeof value.error === "string")
    throw new Error(value.error);
  return parse(value);
}
export function useBossWorkspace(ownerId: string) {
  return useQuery({
    queryKey: ["private-boss", ownerId],
    queryFn: async () => safe(await getPrivateBossWorkspace({ credentials: "same-origin" }), x => bossViewSchema.parse(x)),
    enabled: Boolean(ownerId), refetchInterval: 30000, refetchOnWindowFocus: true, staleTime: 0,
  });
}
export function useBossCommand(ownerId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (command: BossCommand) => safe(await postPrivateBossCommand(command, { credentials: "same-origin" }), x => bossViewSchema.parse(x)),
    onSuccess: data => { client.setQueryData(["private-boss", ownerId], (current: unknown) => {
      const previous = bossViewSchema.safeParse(current);
      return previous.success && previous.data.revision > data.revision ? previous.data : data;
    }); },
  });
}
export function useBossSearch() {
  return useMutation({
    mutationFn: async (query: string) => safe(await postPrivateBossSearch({ query }, { credentials: "same-origin" }), x => bossSearchResultSchema.parse(x)),
  });
}
export function useBossAnalyze(ownerId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { query: string; instructions: string }) => safe(await postPrivateBossAnalyze(input, { credentials: "same-origin" }), x => bossAnalysisResultSchema.parse(x)),
    onSettled: () => { void client.invalidateQueries({ queryKey: ["private-boss", ownerId] }); },
  });
}
export function useBossIntake(ownerId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: import("@workspace/aimm-staging-contracts").BossIntakeInput) =>
      safe(await postPrivateBossWebsiteIntake(input, { credentials: "same-origin" }), x => bossViewSchema.parse(x)),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ["private-boss", ownerId] }); },
  });
}
export type { BossCommand, BossView } from "@workspace/aimm-staging-contracts";
