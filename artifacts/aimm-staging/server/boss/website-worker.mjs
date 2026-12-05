// One exact human-supplied HTTPS page. No credentials, redirects, links, scripts,
// search engines, model calls or retries. Runs outside the server's no-egress process.
import https from "node:https";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { pathToFileURL } from "node:url";

const blocked = new BlockList();
for (const [address, prefix] of [["0.0.0.0",8],["10.0.0.0",8],["100.64.0.0",10],
  ["127.0.0.0",8],["169.254.0.0",16],["172.16.0.0",12],["192.0.0.0",24],
  ["192.0.2.0",24],["192.88.99.0",24],["192.168.0.0",16],["198.18.0.0",15],["198.51.100.0",24],
  ["203.0.113.0",24],["224.0.0.0",4],["240.0.0.0",4]])
  blocked.addSubnet(address, prefix, "ipv4");
export function publicAddress(address) {
  return isIP(address) === 4 && !blocked.check(address, "ipv4");
}
export function exactWebsite(value) {
  const u = new URL(value);
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash ||
      (u.port && u.port !== "443") || isIP(u.hostname) ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(u.hostname))
    throw new Error("unsafe_url");
  return u;
}
export function validGstin(value) {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value)) return false;
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let sum = 0, factor = 2;
  for (let i = 13; i >= 0; i--) {
    const product = alphabet.indexOf(value[i]) * factor;
    sum += Math.floor(product / 36) + product % 36;
    factor = factor === 2 ? 1 : 2;
  }
  return value[14] === alphabet[(36 - sum % 36) % 36];
}
function decodeEntities(text) {
  return text.replace(/&(?:amp|lt|gt|quot|apos|nbsp);|&#(?:x[0-9a-f]+|\d+);/gi, value => {
    const named = { "&amp;":"&", "&lt;":"<", "&gt;":">", "&quot;":'"', "&apos;":"'", "&nbsp;":" " };
    if (named[value.toLowerCase()]) return named[value.toLowerCase()];
    const hex = value[2]?.toLowerCase() === "x";
    const n = parseInt(value.slice(hex ? 3 : 2, -1), hex ? 16 : 10);
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : " ";
  });
}
export function pageBrief(html, question, department) {
  const text = decodeEntities(html.replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\/(?:p|div|li|h[1-6]|section|article|tr)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, " ")).replace(/[^\S\n]+/g, " ").trim().slice(0, 64000);
  const candidates = [...new Set((text.toUpperCase().match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g) || [])
    .filter(validGstin))].slice(0, 10);
  const words = { finance:["gst","invoice","tax","revenue","profit"], sales:["sales","order","product","customer"],
    hr:["staff","employee","hiring","career","team"], production:["manufactur","production","machine","material","packaging"],
    marketing:["service","contact","brand","marketing","product"] };
  const terms = [...new Set((question.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [])
    .filter(w => !["the","and","what","find","number","please","give","this","from"].includes(w)))];
  const isGst = /\bgst(?:in)?\b/i.test(question);
  const required = isGst ? ["gst", ...candidates.map(c => c.toLowerCase())] : [...terms, ...(words[department] || [])];
  const lines = text.split(/\n|(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
  const selected = lines.filter(line => required.some(t => line.toLowerCase().includes(t))).slice(0, 3);
  const gstin = candidates.length === 1 ? candidates[0] : null;
  const matched = candidates.length ? lines.find(line => line.toUpperCase().includes(candidates[0])) || "" : "";
  const position = matched.toUpperCase().indexOf(candidates[0] || "");
  const sourceExcerpt = matched.slice(Math.max(0, position - 120), position + 180);
  const brief = (selected.map(line => line.slice(0, 180)).join(" ") ||
    "The supplied page contained no matching text for this question and department.").slice(0, 600);
  return { brief, gstin, candidates, sourceExcerpt,
    status: selected.length || candidates.length ? "source_unverified" : "no_match",
    note: candidates.length > 1 ? "Multiple GSTINs appear on this page. Choose Manual; no number was selected automatically."
      : gstin ? "A checksum-valid GSTIN is mentioned on this page; company ownership and GST registration are not verified."
      : isGst ? "No checksum-valid GSTIN was visible on the supplied page. Choose Manual or provide another exact page."
      : "Brief extracted from the supplied page only; not a model answer or verified business record." };
}

if (typeof process.send === "function" && process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
let request;
function finish(data) { process.send?.(data); process.exit(0); }
process.once("disconnect", () => { request?.destroy(); process.exit(0); });
process.once("message", async input => {
  try {
    if (typeof input?.question !== "string" || input.question.length > 200 ||
        !["finance","sales","hr","production","marketing"].includes(input.department)) throw new Error("invalid");
    const url = exactWebsite(input.url);
    const addresses = await lookup(url.hostname, { family: 4, all: true, verbatim: true });
    if (!addresses.length || addresses.some(row => !publicAddress(row.address))) throw new Error("unsafe_dns");
    const pinned = addresses[0].address;
    request = https.get(url, {
      // Pin validated DNS; TLS still verifies the original hostname.
      lookup: (_host, options, callback) => options?.all
        ? callback(null, [{ address: pinned, family: 4 }]) : callback(null, pinned, 4),
      headers: { Accept: "text/html,text/plain", "Accept-Encoding": "identity", "User-Agent": "AiMoneyMaker-owner-page-check/1.0" },
      timeout: 6500,
    }, response => {
      if (response.statusCode !== 200 ||
          !/^(text\/html|text\/plain|application\/xhtml\+xml)\b/i.test(response.headers["content-type"] || "")) {
        response.destroy(); finish({ error: "page_unavailable_or_redirect", httpStatus: response.statusCode || null }); return;
      }
      let bytes = 0; const parts = [];
      response.on("data", chunk => {
        bytes += chunk.length;
        if (bytes > 262144) { request.destroy(); finish({ error: "page_too_large" }); return; }
        parts.push(chunk);
      });
      response.once("error", () => finish({ error: "page_failed" }));
      response.once("end", () => finish({ ...pageBrief(Buffer.concat(parts).toString("utf8"), input.question, input.department), httpStatus: 200 }));
    });
    request.once("timeout", () => { request.destroy(); finish({ error: "timeout" }); });
    request.once("error", () => finish({ error: "page_failed" }));
  } catch { finish({ error: "unsafe_or_unavailable_page" }); }
});
// An independent child process stop; no event can start a second page request.
setTimeout(() => { request?.destroy(); process.exit(1); }, 10000).unref();
}
