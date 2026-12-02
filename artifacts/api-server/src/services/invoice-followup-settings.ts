import { eq } from "drizzle-orm";
import { db, invoiceFollowupSettings } from "@workspace/db";

export async function getSIEEnabled(ownerId: string): Promise<boolean> {
  const [settings] = await db
    .select({ enabled: invoiceFollowupSettings.sieEnabled })
    .from(invoiceFollowupSettings)
    .where(eq(invoiceFollowupSettings.ownerId, ownerId))
    .limit(1);

  // Preserve the existing behavior for owners who have not changed this setting.
  return settings?.enabled ?? true;
}

export async function setSIEEnabled(
  ownerId: string,
  enabled: boolean,
): Promise<boolean> {
  const [settings] = await db
    .insert(invoiceFollowupSettings)
    .values({ ownerId, sieEnabled: enabled })
    .onConflictDoUpdate({
      target: invoiceFollowupSettings.ownerId,
      set: { sieEnabled: enabled, updatedAt: new Date() },
    })
    .returning({ enabled: invoiceFollowupSettings.sieEnabled });

  if (!settings) {
    throw new Error("Could not save the SIE setting.");
  }
  return settings.enabled;
}
