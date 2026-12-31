import type { HalaqahState } from "@/types/halaqah";

const DEFAULT_PUBLIC_ORIGIN = "https://halaqah-tracker-azure.vercel.app";

function absolutizeAssetUrls(obj: unknown): unknown {
  if (typeof obj === "string") {
    if (obj.startsWith("/api/files?")) {
      return `${DEFAULT_PUBLIC_ORIGIN}${obj}`;
    }
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(absolutizeAssetUrls);
  }
  if (obj && typeof obj === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      out[k] = absolutizeAssetUrls(v);
    }
    return out;
  }
  return obj;
}

/**
 * Non-blocking mirror to Google Sheets Apps Script Webhook.
 * When GAS_SYNC_WEBHOOK_URL (or Admin Settings webhook URL) is set,
 * every mutation mirrors automatically into Google Sheet as a live backup.
 */
export async function mirrorToGoogleSheet(
  state: HalaqahState,
  event: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const url =
    state.settings.sheetSyncWebhookUrl || process.env.GAS_SYNC_WEBHOOK_URL || "";
  if (!url) return { ok: false, error: "not_configured" };
  const secret =
    state.settings.sheetSyncSecret || process.env.GAS_SYNC_SECRET || "";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      redirect: "follow",
      body: JSON.stringify({
        secret,
        event,
        payload: absolutizeAssetUrls(payload),
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.warn("[sheet-mirror] HTTP error:", res.status, text.slice(0, 200));
      return { ok: false, error: `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.warn("[sheet-mirror] Mirror warning:", err);
    return { ok: false, error: String(err) };
  } finally {
    clearTimeout(timer);
  }
}
