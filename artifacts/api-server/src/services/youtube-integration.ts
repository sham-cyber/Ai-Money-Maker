import { createHash, randomBytes } from "node:crypto";
import { OAuth2Client, type Credentials } from "google-auth-library";
import { getOwnerCredential, saveOwnerCredential } from "./owner-api-vault";

const CALLBACK_PATH = "/api/integrations/youtube/callback";
const YOUTUBE_READONLY_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";

export type YouTubeChannel = {
  id: string;
  title: string;
};

export type YouTubeComment = {
  providerId: string;
  channelId: string;
  videoId: string;
  authorDisplayName: string | null;
  text: string;
  sourceUrl: string;
};

type YouTubeChannelList = {
  items?: Array<{
    id?: string;
    snippet?: { title?: string };
  }>;
  nextPageToken?: string;
};

type YouTubeCommentThreadList = {
  items?: Array<{
    snippet?: {
      videoId?: string;
      topLevelComment?: {
        id?: string;
        snippet?: {
          textOriginal?: string;
          textDisplay?: string;
          authorDisplayName?: string;
        };
      };
    };
  }>;
  nextPageToken?: string;
};

type SavedCredentials = Credentials;

export class YouTubeIntegrationError extends Error {
  constructor(
    readonly kind:
      | "not_configured"
      | "not_authorized"
      | "provider_error"
      | "invalid_channel",
  ) {
    super(kind);
    this.name = "YouTubeIntegrationError";
  }
}

export function getYouTubeOAuthConfiguration():
  | { clientId: string; clientSecret: string; redirectUri: string }
  | null {
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
  const rawRedirectUri = process.env.YOUTUBE_OAUTH_REDIRECT_URI?.trim();
  if (!clientId || !clientSecret || !rawRedirectUri) return null;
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
    return { clientId, clientSecret, redirectUri: redirectUri.toString() };
  } catch {
    return null;
  }
}

export function createYouTubeOAuthState(): string {
  return randomBytes(32).toString("base64url");
}

export function hashYouTubeOAuthState(state: string): string {
  return createHash("sha256").update(state, "utf8").digest("hex");
}

export function createYouTubeAuthorizationUrl(
  config: { clientId: string; redirectUri: string },
  state: string,
): string {
  const client = new OAuth2Client(config.clientId, undefined, config.redirectUri);
  return client.generateAuthUrl({
    access_type: "offline",
    include_granted_scopes: true,
    prompt: "consent",
    scope: [YOUTUBE_READONLY_SCOPE],
    state,
  });
}

function createOAuthClient(
  config: { clientId: string; clientSecret: string; redirectUri: string },
): OAuth2Client {
  return new OAuth2Client(
    config.clientId,
    config.clientSecret,
    config.redirectUri,
  );
}

export async function exchangeYouTubeAuthorizationCode(
  code: string,
  config: { clientId: string; clientSecret: string; redirectUri: string },
): Promise<Credentials> {
  const client = createOAuthClient(config);
  try {
    const { tokens } = await client.getToken(code);
    if (!tokens.refresh_token || !tokens.scope?.includes(YOUTUBE_READONLY_SCOPE)) {
      throw new YouTubeIntegrationError("provider_error");
    }
    return tokens;
  } catch (error) {
    if (error instanceof YouTubeIntegrationError) throw error;
    throw new YouTubeIntegrationError("provider_error");
  }
}

export async function saveYouTubeCredentials(
  ownerId: string,
  credentials: Credentials,
): Promise<void> {
  await saveOwnerCredential(ownerId, "youtube", JSON.stringify(credentials));
}

async function authorizedClient(
  ownerId: string,
): Promise<{ client: OAuth2Client; accessToken: string }> {
  const config = getYouTubeOAuthConfiguration();
  if (!config) throw new YouTubeIntegrationError("not_configured");
  let saved: SavedCredentials | null = null;
  try {
    const raw = await getOwnerCredential(ownerId, "youtube");
    if (raw) saved = JSON.parse(raw) as SavedCredentials;
  } catch {
    throw new YouTubeIntegrationError("not_authorized");
  }
  if (!saved?.refresh_token) {
    throw new YouTubeIntegrationError("not_authorized");
  }
  const client = createOAuthClient(config);
  client.setCredentials(saved);
  try {
    const { token } = await client.getAccessToken();
    if (!token) throw new YouTubeIntegrationError("not_authorized");
    await saveYouTubeCredentials(ownerId, client.credentials);
    return { client, accessToken: token };
  } catch (error) {
    if (error instanceof YouTubeIntegrationError) throw error;
    throw new YouTubeIntegrationError("not_authorized");
  }
}

async function youtubeGet<T>(
  path: string,
  accessToken: string,
  params: Record<string, string>,
): Promise<T> {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  let response: globalThis.Response;
  try {
    response = await fetch(url, {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new YouTubeIntegrationError("provider_error");
  }
  const result = (await response.json().catch(() => null)) as
    | (T & { error?: unknown })
    | null;
  if (!response.ok || !result || result.error) {
    throw new YouTubeIntegrationError("provider_error");
  }
  return result;
}

export function mapYouTubeCommentThreads(
  threads: YouTubeCommentThreadList["items"],
  channelId: string,
): YouTubeComment[] {
  const comments: YouTubeComment[] = [];
  for (const thread of threads ?? []) {
    const videoId = thread.snippet?.videoId;
    const comment = thread.snippet?.topLevelComment;
    const providerId = comment?.id;
    const text =
      comment?.snippet?.textOriginal?.trim() ||
      comment?.snippet?.textDisplay?.trim() ||
      "";
    if (
      !providerId ||
      !videoId ||
      !text ||
      !/^[\w-]+$/.test(providerId) ||
      !/^[\w-]+$/.test(videoId)
    ) {
      continue;
    }
    comments.push({
      providerId,
      channelId,
      videoId,
      authorDisplayName:
        comment?.snippet?.authorDisplayName?.trim().slice(0, 200) || null,
      text: text.slice(0, 12_000),
      sourceUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&lc=${encodeURIComponent(providerId)}`,
    });
  }
  return comments;
}

export async function listYouTubeChannels(ownerId: string): Promise<YouTubeChannel[]> {
  const { accessToken } = await authorizedClient(ownerId);
  const channels: YouTubeChannel[] = [];
  let pageToken: string | undefined;
  do {
    const page = await youtubeGet<YouTubeChannelList>("channels", accessToken, {
      part: "snippet",
      mine: "true",
      maxResults: "50",
      ...(pageToken ? { pageToken } : {}),
    });
    for (const channel of page.items ?? []) {
      if (channel.id && channel.snippet?.title) {
        channels.push({ id: channel.id, title: channel.snippet.title.slice(0, 200) });
      }
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
  return channels;
}

export async function importYouTubeChannelComments(
  ownerId: string,
  channelId: string,
): Promise<YouTubeComment[]> {
  if (!/^[\w-]+$/.test(channelId)) {
    throw new YouTubeIntegrationError("invalid_channel");
  }
  const { accessToken } = await authorizedClient(ownerId);
  const comments: YouTubeComment[] = [];
  let pageToken: string | undefined;
  do {
    const page = await youtubeGet<YouTubeCommentThreadList>("commentThreads", accessToken, {
      allThreadsRelatedToChannelId: channelId,
      part: "snippet",
      maxResults: "100",
      textFormat: "plainText",
      ...(pageToken ? { pageToken } : {}),
    });
    comments.push(...mapYouTubeCommentThreads(page.items, channelId));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return comments;
}
