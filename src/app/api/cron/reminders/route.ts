import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { readState } from "@/lib/store";
import { runDailyReminderNotification } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  const admin = await getAdminSession();

  const authorized =
    Boolean(admin) ||
    (Boolean(cronSecret) && authHeader === `Bearer ${cronSecret}`);

  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const state = await readState(true);
  const result = await runDailyReminderNotification(state);
  return NextResponse.json({ ok: true, ...result });
}
