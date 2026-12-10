import { Router, type IRouter } from "express";
import healthRouter from "./health";
import invoiceFollowupRouter from "./invoice-followup";
import invoiceFollowupCallsRouter from "./invoice-followup-calls";
import invoiceFollowupWelcomeMessagesRouter from "./invoice-followup-welcome-messages";
import socialInquiriesRouter from "./social-inquiries";
import telegramRouter from "./telegram";
import metaSocialRouter from "./meta-social";
import youtubeRouter from "./youtube";
import aiCompanionRouter from "./ai-companion";
import businessReportsRouter from "./business-reports";
import businessVoiceRouter from "./business-voice";
import businessProductsRouter from "./business-products";
import ownerApiSettingsRouter from "./owner-api-settings";
import ownerInboxRouter from "./owner-inbox";
import whatsappCustomerInboxRouter from "./whatsapp-customer-inbox";

const router: IRouter = Router();

router.use(healthRouter);
router.use(socialInquiriesRouter);
router.use(telegramRouter);
router.use(metaSocialRouter);
router.use(youtubeRouter);
router.use(invoiceFollowupWelcomeMessagesRouter);
router.use(invoiceFollowupRouter);
router.use(invoiceFollowupCallsRouter);
router.use(aiCompanionRouter);
router.use(businessReportsRouter);
router.use(businessProductsRouter);
router.use(businessVoiceRouter);
router.use(ownerApiSettingsRouter);
router.use(ownerInboxRouter);
router.use(whatsappCustomerInboxRouter);

export default router;
