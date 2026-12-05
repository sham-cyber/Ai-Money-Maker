import net from "node:net";
import { syncBuiltinESMExports } from "node:module";

export function installEgressBlock() {
  const blocked = () => {
    throw new Error("STAGING_EXTERNAL_BLOCKED: outbound connections are disabled.");
  };
  // Incoming HTTP connections and Vite HMR still work; initiating TCP/Unix
  // connections (including raw sockets, HTTP, HTTPS and TLS) does not.
  net.Socket.prototype.connect = blocked as typeof net.Socket.prototype.connect;
  syncBuiltinESMExports();
  globalThis.fetch = blocked as typeof fetch;
}
