/**
 * Free 5-minute trigger helper for Google Apps Script (no paid Vercel plan required).
 * Calls the Next.js /api/cron/reminders?mode=pre_start endpoint every 5 minutes.
 * The server only sends Telegram once per session, ~10 minutes before startTime,
 * with the book name, book file link, and "อ่านต่อจากหน้า ...".
 *
 * Setup:
 * 1. Paste this file into your bound Apps Script project.
 * 2. Project Settings -> Script Properties -> add `CRON_SECRET` matching Vercel env var.
 * 3. Triggers -> Add Trigger -> checkPreStartReminder -> Time-driven -> Minutes timer -> Every 5 minutes.
 */
function checkPreStartReminder() {
  var secret = PropertiesService.getScriptProperties().getProperty("CRON_SECRET");
  if (!secret) {
    throw new Error("Missing Script Property: CRON_SECRET");
  }
  var url = "https://halaqah-tracker-azure.vercel.app/api/cron/reminders?mode=pre_start";
  var res = UrlFetchApp.fetch(url, {
    method: "get",
    headers: { Authorization: "Bearer " + secret },
    muteHttpExceptions: true,
  });
  Logger.log(res.getResponseCode() + ": " + res.getContentText());
}
