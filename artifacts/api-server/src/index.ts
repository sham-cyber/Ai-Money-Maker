import app from "./app";
import { logger } from "./lib/logger";
import { startInvoiceFollowupReminderScheduler } from "./services/invoice-followup-reminders";
import { startInvoiceFollowupWelcomeMessageScheduler } from "./services/invoice-followup-welcome-messages";
import { startBusinessReportScheduler } from "./services/business-report-automation";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);
const backgroundSchedulersEnabled =
  process.env.API_BACKGROUND_SCHEDULERS !== "false";

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
  if (backgroundSchedulersEnabled) {
    startInvoiceFollowupReminderScheduler();
    startInvoiceFollowupWelcomeMessageScheduler();
    startBusinessReportScheduler();
  } else {
    logger.info(
      "Background schedulers disabled by API_BACKGROUND_SCHEDULERS=false",
    );
  }
});
