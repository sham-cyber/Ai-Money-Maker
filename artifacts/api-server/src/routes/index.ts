import { Router, type IRouter } from "express";
import healthRouter from "./health";
import invoiceFollowupRouter from "./invoice-followup";
import invoiceFollowupCallsRouter from "./invoice-followup-calls";
import invoiceFollowupWelcomeMessagesRouter from "./invoice-followup-welcome-messages";
import socialInquiriesRouter from "./social-inquiries";
import telegramRouter from "./telegram";
import aiCompanionRouter from "./ai-companion";
import businessReportsRouter from "./business-reports";
import businessVoiceRouter from "./business-voice";

const router: IRouter = Router();

router.use(healthRouter);
router.use(socialInquiriesRouter);
router.use(telegramRouter);
router.use(invoiceFollowupWelcomeMessagesRouter);
router.use(invoiceFollowupRouter);
router.use(invoiceFollowupCallsRouter);
router.use(aiCompanionRouter);
router.use(businessReportsRouter);
router.use(businessVoiceRouter);

export default router;
