// Staging never logs request bodies, headers or record contents.
const messageOnly = (...args: unknown[]) => {
  const message = args.findLast(value => typeof value === "string");
  if (message) console.log("[staging]", message);
};
export const logger = {
  info: messageOnly, warn: messageOnly, error: messageOnly, debug: messageOnly,
};
