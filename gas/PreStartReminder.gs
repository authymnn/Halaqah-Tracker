/**
 * Free 5-minute trigger helper for Google Apps Script (no paid Vercel plan required).
 * Calls the Next.js /api/cron/reminders?mode=pre_start endpoint every 5 minutes.
 * The server only sends Telegram once per session, ~10 minutes before startTime,
 * with the book name, book file link, and "อ่านต่อจากหน้า ...".
 *
 * Setup:
 * 1. Paste this file into your bound Apps Script project.
 * 2. Uses existing Script Property `MIRROR_SECRET` (matching `GAS_SYNC_SECRET` on Vercel).
 * 3. Triggers -> Add Trigger -> checkPreStartReminder -> Time-driven -> Minutes timer -> Every 5 minutes.
 */
function checkPreStartReminder() {
  var secret =
    PropertiesService.getScriptProperties().getProperty("CRON_SECRET") ||
    PropertiesService.getScriptProperties().getProperty("MIRROR_SECRET");
  if (!secret) {
    throw new Error("Missing Script Property: MIRROR_SECRET");
  }
  var url = "https://halaqah-tracker-azure.vercel.app/api/cron/reminders?mode=pre_start";
  var res = UrlFetchApp.fetch(url, {
    method: "get",
    headers: { Authorization: "Bearer " + secret },
    muteHttpExceptions: true,
  });
  Logger.log(res.getResponseCode() + ": " + res.getContentText());
}
