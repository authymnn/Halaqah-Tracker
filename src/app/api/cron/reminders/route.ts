import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { mutateState, readState } from "@/lib/store";
import {
  runDailyReminderNotification,
  runPreStartReminderNotification,
} from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  const mirrorSecret = process.env.GAS_SYNC_SECRET;
  const admin = await getAdminSession();

  const authorized =
    Boolean(admin) ||
    (Boolean(cronSecret) && authHeader === `Bearer ${cronSecret}`) ||
    (Boolean(mirrorSecret) && authHeader === `Bearer ${mirrorSecret}`);

  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") || "daily";
  const force = url.searchParams.get("force") === "1";
  const skipMarkSent = url.searchParams.get("preview") === "1";

  if (mode === "pre_start") {
    const state = await readState(true);
    const result = await runPreStartReminderNotification(state, { force });
    if (result.sent && result.sessionId && !skipMarkSent) {
      const sid = result.sessionId;
      await mutateState((s) => {
        const list = s.tenMinSentSessionIds || [];
        if (!list.includes(sid)) {
          s.tenMinSentSessionIds = [...list, sid].slice(-50);
        }
      });
    }
    return NextResponse.json({ ok: true, preview: skipMarkSent, ...result });
  }

  const state = await readState(true);
  const result = await runDailyReminderNotification(state);
  return NextResponse.json({ ok: true, ...result });
}
