import { createHash, randomBytes } from "node:crypto";
import {
  safeMetaApiFailure,
  type SafeMetaApiFailure,
} from "./meta-api-errors";

const CALLBACK_PATH = "/api/integrations/meta/callback";
const DEFAULT_GRAPH_API_VERSION = "v23.0";
const META_OAUTH_SCOPES = [
  "business_management",
  "whatsapp_business_management",
  "pages_show_list",
  "pages_manage_metadata",
  "pages_read_engagement",
  "instagram_basic",
  "instagram_manage_messages",
  "instagram_manage_comments",
];

export type MetaSocialAsset = {
  channel: "whatsapp" | "instagram";
  businessAccountId: string;
  providerAccountId: string;
  displayName: string;
};

export class MetaSocialIntegrationError extends Error {
  constructor(
    readonly kind: "not_configured" | "provider_error" | "no_assets",
    readonly metaApiFailure?: SafeMetaApiFailure,
  ) {
    super(kind);
    this.name = "MetaSocialIntegrationError";
  }
}

export function getMetaOAuthConfiguration():
  | { appId: string; appSecret: string; redirectUri: string }
  | null {
  const appId = process.env.META_APP_ID?.trim();
  const appSecret =
    process.env.META_APP_SECRET?.trim() ||
    process.env.WHATSAPP_APP_SECRET?.trim();
  const rawRedirectUri = process.env.META_OAUTH_REDIRECT_URI?.trim();
  if (!appId || !appSecret || !rawRedirectUri) {
    return null;
  }

  try {
    const redirectUri = new URL(rawRedirectUri);
    if (
      redirectUri.protocol !== "https:" ||
      redirectUri.pathname !== CALLBACK_PATH ||
      redirectUri.search ||
      redirectUri.hash ||
      redirectUri.username ||
      redirectUri.password
    ) {
      return null;
    }
    return { appId, appSecret, redirectUri: redirectUri.toString() };
  } catch {
    return null;
  }
}

export function getMetaWebhookVerifyToken(): string | null {
  return (
    process.env.META_WEBHOOK_VERIFY_TOKEN?.trim() ||
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() ||
    null
  );
}

export function getMetaAppSecret(): string | null {
  return (
    process.env.META_APP_SECRET?.trim() ||
    process.env.WHATSAPP_APP_SECRET?.trim() ||
    null
  );
}

export function createMetaOAuthState(): string {
  return randomBytes(32).toString("base64url");
}

export function hashMetaOAuthState(state: string): string {
  return createHash("sha256").update(state, "utf8").digest("hex");
}

export function createMetaAuthorizationUrl(
  appId: string,
  redirectUri: string,
  state: string,
): string {
  const url = new URL("https://www.facebook.com/v23.0/dialog/oauth");
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", META_OAUTH_SCOPES.join(","));
  url.searchParams.set("state", state);
  return url.toString();
}

function graphApiVersion(): string {
  const version =
    process.env.META_GRAPH_API_VERSION?.trim() || DEFAULT_GRAPH_API_VERSION;
  if (!/^v\d+\.\d+$/.test(version)) {
    throw new MetaSocialIntegrationError("not_configured");
  }
  return version;
}

async function graphGet<T>(
  path: string,
  accessToken: string,
  params: Record<string, string> = {},
): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${graphApiVersion()}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  url.searchParams.set("access_token", accessToken);

  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new MetaSocialIntegrationError("provider_error");
  }
  const result = (await response.json().catch(() => null)) as
    | (T & { error?: unknown })
    | null;
  if (!response.ok || !result || result.error) {
    throw new MetaSocialIntegrationError(
      "provider_error",
      safeMetaApiFailure(response.status, result),
    );
  }
  return result;
}

async function graphPost(
  path: string,
  accessToken: string,
  params: Record<string, string> = {},
): Promise<void> {
  const url = new URL(`https://graph.facebook.com/${graphApiVersion()}${path}`);
  const body = new URLSearchParams({ ...params, access_token: accessToken });
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new MetaSocialIntegrationError("provider_error");
  }
  const result = (await response.json().catch(() => null)) as
    | { success?: unknown; error?: unknown }
    | null;
  if (!response.ok || result?.error || result?.success === false) {
    throw new MetaSocialIntegrationError(
      "provider_error",
      safeMetaApiFailure(response.status, result),
    );
  }
}

type GraphList<T> = { data?: T[] };

type MetaPage = {
  id?: string;
  name?: string;
  access_token?: string;
  instagram_business_account?: { id?: string; username?: string };
};

type MetaBusiness = { id?: string; name?: string };
type MetaWhatsAppBusinessAccount = { id?: string; name?: string };
type MetaPhoneNumber = {
  id?: string;
  display_phone_number?: string;
  verified_name?: string;
};

async function exchangeAuthorizationCode(
  code: string,
  config: { appId: string; appSecret: string; redirectUri: string },
): Promise<string> {
  const url = new URL(`https://graph.facebook.com/${graphApiVersion()}/oauth/access_token`);
  url.searchParams.set("client_id", config.appId);
  url.searchParams.set("client_secret", config.appSecret);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("code", code);
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new MetaSocialIntegrationError("provider_error");
  }
  const result = (await response.json().catch(() => null)) as
    | { access_token?: unknown; error?: unknown }
    | null;
  if (
    !response.ok ||
    !result ||
    typeof result.access_token !== "string" ||
    result.error
  ) {
    throw new MetaSocialIntegrationError(
      "provider_error",
      safeMetaApiFailure(response.status, result),
    );
  }
  return result.access_token;
}

export async function discoverAndSubscribeMetaAssets(
  accessToken: string,
): Promise<MetaSocialAsset[]> {
  const assets: MetaSocialAsset[] = [];
  const pages = await graphGet<GraphList<MetaPage>>(
    "/me/accounts",
    accessToken,
    {
      fields: "id,name,access_token,instagram_business_account{id,username}",
      limit: "100",
    },
  );

  for (const page of pages.data ?? []) {
    const pageToken = page.access_token;
    const instagram = page.instagram_business_account;
    if (
      page.id &&
      pageToken &&
      instagram?.id &&
      typeof instagram.id === "string"
    ) {
      await graphPost(
        `/${encodeURIComponent(instagram.id)}/subscribed_apps`,
        pageToken,
        { subscribed_fields: "messages,comments" },
      );
      assets.push({
        channel: "instagram",
        businessAccountId: page.id,
        providerAccountId: instagram.id,
        displayName:
          instagram.username?.trim() || page.name?.trim() || "Instagram business account",
      });
    }
  }

  const businesses = await graphGet<GraphList<MetaBusiness>>(
    "/me/businesses",
    accessToken,
    { fields: "id,name", limit: "100" },
  );
  for (const business of businesses.data ?? []) {
    if (!business.id) {
      continue;
    }
    const whatsappAccounts = await graphGet<
      GraphList<MetaWhatsAppBusinessAccount>
    >(`/${encodeURIComponent(business.id)}/owned_whatsapp_business_accounts`, accessToken, {
      fields: "id,name",
      limit: "100",
    });
    for (const account of whatsappAccounts.data ?? []) {
      if (!account.id) {
        continue;
      }
      const phoneNumbers = await graphGet<GraphList<MetaPhoneNumber>>(
        `/${encodeURIComponent(account.id)}/phone_numbers`,
        accessToken,
        { fields: "id,display_phone_number,verified_name", limit: "100" },
      );
      await graphPost(
        `/${encodeURIComponent(account.id)}/subscribed_apps`,
        accessToken,
      );
      for (const phone of phoneNumbers.data ?? []) {
        if (phone.id) {
          assets.push({
            channel: "whatsapp",
            businessAccountId: account.id,
            providerAccountId: phone.id,
            displayName:
              phone.verified_name?.trim() ||
              phone.display_phone_number?.trim() ||
              account.name?.trim() ||
              "WhatsApp business number",
          });
        }
      }
    }
  }
  if (!assets.length) {
    throw new MetaSocialIntegrationError("no_assets");
  }
  return assets;
}

export async function completeMetaAuthorization(
  code: string,
  config: { appId: string; appSecret: string; redirectUri: string },
): Promise<MetaSocialAsset[]> {
  const accessToken = await exchangeAuthorizationCode(code, config);
  return discoverAndSubscribeMetaAssets(accessToken);
}
