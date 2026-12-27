import type { HalaqahState } from "@/types/halaqah";

/**
 * Optional non-blocking mirror to Google Sheets Apps Script Webhook.
 * If the admin configures a GAS webhook URL in Settings or env vars,
 * every update can also mirror cleanly to the Google Sheet as a backup
 * without slowing down or breaking the web app.
 */
export async function mirrorToGoogleSheet(
  state: HalaqahState,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  const url =
    state.settings.sheetSyncWebhookUrl || process.env.GAS_SYNC_WEBHOOK_URL || "";
  if (!url) return;
  const secret =
    state.settings.sheetSyncSecret || process.env.GAS_SYNC_SECRET || "";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, event, payload }),
      signal: controller.signal,
    });
  } catch (err) {
    console.warn("[sheet-mirror] Mirror warning:", err);
  } finally {
    clearTimeout(timer);
  }
}
