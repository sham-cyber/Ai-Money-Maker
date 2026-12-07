import net from "node:net";
import { syncBuiltinESMExports } from "node:module";

export function installEgressBlock({ allowLocalApiPort } = {}) {
  const originalConnect = net.Socket.prototype.connect;
  const blocked = () => {
    throw new Error("STAGING_EXTERNAL_BLOCKED: outbound connections are disabled.");
  };

  net.Socket.prototype.connect = function (...args) {
    // Node's net.connect wrapper can pass its overload arguments as one tuple.
    const connectArgs = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    const options = typeof connectArgs[0] === "object" && connectArgs[0] !== null
      ? connectArgs[0]
      : { port: connectArgs[0], host: typeof connectArgs[1] === "string" ? connectArgs[1] : undefined };
    const host = options.host ?? options.hostname;
    const port = Number(options.port);
    if (
      allowLocalApiPort &&
      port === Number(allowLocalApiPort) &&
      host === "127.0.0.1"
    ) {
      return originalConnect.apply(this, connectArgs);
    }
    return blocked();
  };
  syncBuiltinESMExports();
  globalThis.fetch = blocked;
}
