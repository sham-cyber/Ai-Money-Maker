import { getAuth } from "@clerk/express";
import { and, eq, gt, lt } from "drizzle-orm";
import { Router, type RequestHandler, type Response } from "express";
import {
  DisconnectMetaSocialAccountsResponse,
  GetMetaSocialConnectionStatusResponse,
  StartMetaSocialAuthorizationResponse,
} from "@workspace/api-zod";
import {
  db,
  metaSocialConnections,
  metaSocialOAuthStates,
} from "@workspace/db";
import {
  completeMetaAuthorization,
  createMetaAuthorizationUrl,
  createMetaOAuthState,
  getMetaAppSecret,
  getMetaOAuthConfiguration,
  getMetaWebhookVerifyToken,
  hashMetaOAuthState,
  MetaSocialIntegrationError,
} from "../services/meta-social-integration";

const router = Router();

const requireUser: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign in to connect Meta accounts." });
    return;
  }
  res.locals.ownerId = userId;
  next();
};

router.use("/invoice-followup/meta-social", requireUser);

function ownerIdFrom(res: Response): string {
  return res.locals.ownerId as string;
}

function isMetaWebhookReady(): boolean {
  return Boolean(getMetaAppSecret() && getMetaWebhookVerifyToken());
}

async function statusForOwner(ownerId: string) {
  const accounts = await db
    .select({
      channel: metaSocialConnections.channel,
      providerAccountId: metaSocialConnections.providerAccountId,
      displayName: metaSocialConnections.displayName,
    })
    .from(metaSocialConnections)
    .where(eq(metaSocialConnections.ownerId, ownerId))
    .orderBy(metaSocialConnections.channel, metaSocialConnections.displayName);
  const configured = Boolean(getMetaOAuthConfiguration() && isMetaWebhookReady());
  return {
    configured,
    connected: accounts.length > 0,
    accounts,
  };
}

router.get(
  "/invoice-followup/meta-social/connection",
  async (_req, res): Promise<void> => {
    res.json(
      GetMetaSocialConnectionStatusResponse.parse(
        await statusForOwner(ownerIdFrom(res)),
      ),
    );
  },
);

router.post(
  "/invoice-followup/meta-social/authorization",
  async (_req, res): Promise<void> => {
    const config = getMetaOAuthConfiguration();
    if (!config || !isMetaWebhookReady()) {
      res.status(503).json({
        error:
          "Meta account linking needs the app ID, app secret, webhook verify token, and callback URL configured.",
      });
      return;
    }
    const ownerId = ownerIdFrom(res);
    const state = createMetaOAuthState();
    await db
      .delete(metaSocialOAuthStates)
      .where(lt(metaSocialOAuthStates.expiresAt, new Date()));
    await db
      .insert(metaSocialOAuthStates)
      .values({
        stateHash: hashMetaOAuthState(state),
        ownerId,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });
    res.json(
      StartMetaSocialAuthorizationResponse.parse({
        authorizationUrl: createMetaAuthorizationUrl(
          config.appId,
          config.redirectUri,
          state,
        ),
      }),
    );
  },
);

router.delete(
  "/invoice-followup/meta-social/connection",
  async (_req, res): Promise<void> => {
    const ownerId = ownerIdFrom(res);
    await db
      .delete(metaSocialConnections)
      .where(eq(metaSocialConnections.ownerId, ownerId));
    res.json(
      DisconnectMetaSocialAccountsResponse.parse(await statusForOwner(ownerId)),
    );
  },
);

router.get(
  "/integrations/meta/callback",
  async (req, res): Promise<void> => {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    const config = getMetaOAuthConfiguration();
    if (!config || !isMetaWebhookReady() || !code || !state || state.length > 256) {
      res.redirect(303, "/social-inquiries?meta=failed");
      return;
    }

    const stateHash = hashMetaOAuthState(state);
    const now = new Date();
    const [storedState] = await db
      .delete(metaSocialOAuthStates)
      .where(
        and(
          eq(metaSocialOAuthStates.stateHash, stateHash),
          gt(metaSocialOAuthStates.expiresAt, now),
        ),
      )
      .returning({ ownerId: metaSocialOAuthStates.ownerId });
    if (!storedState) {
      res.redirect(303, "/social-inquiries?meta=failed");
      return;
    }

    try {
      const assets = await completeMetaAuthorization(code, config);
      await db.transaction(async (tx) => {
        for (const asset of assets) {
          await tx
            .insert(metaSocialConnections)
            .values({ ownerId: storedState.ownerId, ...asset })
            .onConflictDoNothing({
              target: [
                metaSocialConnections.channel,
                metaSocialConnections.providerAccountId,
              ],
            });
          const [connection] = await tx
            .select({ ownerId: metaSocialConnections.ownerId })
            .from(metaSocialConnections)
            .where(
              and(
                eq(metaSocialConnections.channel, asset.channel),
                eq(
                  metaSocialConnections.providerAccountId,
                  asset.providerAccountId,
                ),
              ),
            )
            .limit(1);
          if (connection?.ownerId !== storedState.ownerId) {
            throw new MetaSocialIntegrationError("provider_error");
          }
        }
      });
      res.redirect(303, "/social-inquiries?meta=connected");
    } catch (error) {
      req.log.warn(
        {
          errorKind:
            error instanceof MetaSocialIntegrationError
              ? error.kind
              : "unexpected",
          ...(error instanceof MetaSocialIntegrationError &&
          error.metaApiFailure
            ? { metaApiFailure: error.metaApiFailure }
            : {}),
        },
        "Meta account authorization did not finish",
      );
      const reason =
        error instanceof MetaSocialIntegrationError &&
        error.kind === "no_assets"
          ? "no-assets"
          : "failed";
      res.redirect(303, `/social-inquiries?meta=${reason}`);
    }
  },
);

export default router;
