import { getAuth } from "@clerk/express";
import { and, eq, gt, lt } from "drizzle-orm";
import { Router, type RequestHandler, type Response } from "express";
import {
  DisconnectYouTubeResponse,
  GetYouTubeConnectionStatusResponse,
  ImportYouTubeCommentsResponse,
  ListYouTubeChannelsResponse,
  SelectYouTubeChannelBody,
  SelectYouTubeChannelResponse,
  StartYouTubeAuthorizationResponse,
} from "@workspace/api-zod";
import {
  db,
  socialInquiries,
  youtubeConnections,
  youtubeOAuthStates,
} from "@workspace/db";
import {
  deleteOwnerCredential,
  getOwnerCredential,
} from "../services/owner-api-vault";
import {
  createYouTubeAuthorizationUrl,
  createYouTubeOAuthState,
  exchangeYouTubeAuthorizationCode,
  getYouTubeOAuthConfiguration,
  hashYouTubeOAuthState,
  importYouTubeChannelComments,
  listYouTubeChannels,
  saveYouTubeCredentials,
  YouTubeIntegrationError,
} from "../services/youtube-integration";

const router = Router();
const callbackPath = "/api/integrations/youtube/callback";

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to manage YouTube imports." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/invoice-followup/youtube", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

function redirectToSocialInquiries(res: Response, status: string): void {
  res.redirect(303, `/social-inquiries?youtube=${encodeURIComponent(status)}`);
}

function integrationErrorResponse(
  res: Response,
  error: unknown,
): void {
  if (!(error instanceof YouTubeIntegrationError)) {
    res.status(502).json({ error: "YouTube could not complete this request. Try again." });
    return;
  }
  if (error.kind === "not_configured") {
    res.status(503).json({
      error: "YouTube authorization is not configured for this app yet.",
    });
    return;
  }
  if (error.kind === "not_authorized") {
    res.status(409).json({
      error: "Reconnect YouTube and grant read-only channel access.",
    });
    return;
  }
  if (error.kind === "invalid_channel") {
    res.status(400).json({ error: "Choose a valid YouTube channel." });
    return;
  }
  res.status(502).json({ error: "YouTube could not complete this request. Try again." });
}

router.get(
  "/invoice-followup/youtube/connection",
  async (_req, res): Promise<void> => {
    const ownerId = ownerIdFrom(res);
    let authorized = false;
    try {
      authorized = Boolean(await getOwnerCredential(ownerId, "youtube"));
    } catch {
      authorized = false;
    }
    const [selectedChannel] = await db
      .select({
        channelId: youtubeConnections.channelId,
        channelTitle: youtubeConnections.channelTitle,
        selectedAt: youtubeConnections.selectedAt,
      })
      .from(youtubeConnections)
      .where(eq(youtubeConnections.ownerId, ownerId))
      .limit(1);
    res.json(GetYouTubeConnectionStatusResponse.parse({
      configured: Boolean(getYouTubeOAuthConfiguration()),
      authorized,
      selectedChannel: selectedChannel ?? null,
    }));
  },
);

router.post(
  "/invoice-followup/youtube/authorization",
  async (_req, res): Promise<void> => {
    const config = getYouTubeOAuthConfiguration();
    if (!config) {
      res.status(503).json({
        error: "YouTube authorization is not configured for this app yet.",
      });
      return;
    }
    const state = createYouTubeOAuthState();
    await db
      .delete(youtubeOAuthStates)
      .where(lt(youtubeOAuthStates.expiresAt, new Date()));
    await db.insert(youtubeOAuthStates).values({
      stateHash: hashYouTubeOAuthState(state),
      ownerId: ownerIdFrom(res),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    res.json(StartYouTubeAuthorizationResponse.parse({
      authorizationUrl: createYouTubeAuthorizationUrl(config, state),
    }));
  },
);

router.get(
  "/invoice-followup/youtube/channels",
  async (_req, res): Promise<void> => {
    try {
      res.json(ListYouTubeChannelsResponse.parse({
        items: await listYouTubeChannels(ownerIdFrom(res)),
      }));
    } catch (error) {
      integrationErrorResponse(res, error);
    }
  },
);

router.put(
  "/invoice-followup/youtube/channel",
  async (req, res): Promise<void> => {
    const parsed = SelectYouTubeChannelBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Choose a valid YouTube channel." });
      return;
    }
    const channelId = parsed.data.channelId.trim();
    try {
      const channels = await listYouTubeChannels(ownerIdFrom(res));
      const channel = channels.find((item) => item.id === channelId);
      if (!channel) {
        res.status(400).json({
          error: "Choose a channel available in your authorized YouTube account.",
        });
        return;
      }
      const [selected] = await db
        .insert(youtubeConnections)
        .values({
          ownerId: ownerIdFrom(res),
          channelId: channel.id,
          channelTitle: channel.title,
          selectedAt: new Date(),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: youtubeConnections.ownerId,
          set: {
            channelId: channel.id,
            channelTitle: channel.title,
            selectedAt: new Date(),
            updatedAt: new Date(),
          },
        })
        .returning({
          channelId: youtubeConnections.channelId,
          channelTitle: youtubeConnections.channelTitle,
          selectedAt: youtubeConnections.selectedAt,
        });
      res.json(SelectYouTubeChannelResponse.parse({ selectedChannel: selected }));
    } catch (error) {
      integrationErrorResponse(res, error);
    }
  },
);

router.post(
  "/invoice-followup/youtube/import",
  async (_req, res): Promise<void> => {
    const ownerId = ownerIdFrom(res);
    const [selected] = await db
      .select()
      .from(youtubeConnections)
      .where(eq(youtubeConnections.ownerId, ownerId))
      .limit(1);
    if (!selected) {
      res.status(409).json({ error: "Select a YouTube channel before importing." });
      return;
    }
    try {
      const comments = await importYouTubeChannelComments(
        ownerId,
        selected.channelId,
      );
      let imported = 0;
      for (let offset = 0; offset < comments.length; offset += 100) {
        const batch = comments.slice(offset, offset + 100);
        const created = await db
          .insert(socialInquiries)
          .values(
            batch.map((comment) => ({
              ownerId,
              channel: "youtube" as const,
              sourceMode: "youtube" as const,
              externalEventId: comment.providerId,
              sourceUrl: comment.sourceUrl,
              senderLabel: comment.authorDisplayName,
              messageText: comment.text,
            })),
          )
          .onConflictDoNothing()
          .returning({ id: socialInquiries.id });
        imported += created.length;
      }
      res.json(ImportYouTubeCommentsResponse.parse({
        channelId: selected.channelId,
        scanned: comments.length,
        imported,
        alreadyImported: comments.length - imported,
      }));
    } catch (error) {
      integrationErrorResponse(res, error);
    }
  },
);

router.delete(
  "/invoice-followup/youtube/connection",
  async (_req, res): Promise<void> => {
    const ownerId = ownerIdFrom(res);
    await db
      .delete(youtubeConnections)
      .where(eq(youtubeConnections.ownerId, ownerId));
    await deleteOwnerCredential(ownerId, "youtube");
    res.json(DisconnectYouTubeResponse.parse({ disconnected: true }));
  },
);

router.get(
  "/integrations/youtube/callback",
  async (req, res): Promise<void> => {
    const config = getYouTubeOAuthConfiguration();
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    if (
      !config ||
      !code ||
      !state ||
      state.length > 256 ||
      req.query.error
    ) {
      redirectToSocialInquiries(res, "failed");
      return;
    }
    const now = new Date();
    const [storedState] = await db
      .delete(youtubeOAuthStates)
      .where(
        and(
          eq(youtubeOAuthStates.stateHash, hashYouTubeOAuthState(state)),
          gt(youtubeOAuthStates.expiresAt, now),
        ),
      )
      .returning({ ownerId: youtubeOAuthStates.ownerId });
    if (!storedState) {
      redirectToSocialInquiries(res, "failed");
      return;
    }
    try {
      const credentials = await exchangeYouTubeAuthorizationCode(code, config);
      await saveYouTubeCredentials(storedState.ownerId, credentials);
      redirectToSocialInquiries(res, "authorized");
    } catch (error) {
      req.log.warn(
        {
          errorType: error instanceof Error ? error.name : "UnknownError",
          callbackPath,
        },
        "YouTube account authorization did not finish",
      );
      redirectToSocialInquiries(res, "failed");
    }
  },
);

export default router;
