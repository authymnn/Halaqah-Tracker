import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { mutateState, readState, toPreviewImageUrl } from "@/lib/store";
import { runDailyReminderNotification, sendTelegramMessage } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function GET() {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const state = await readState(true);
  return NextResponse.json(
    {
      settings: {
        ...state.settings,
        qrImageUrl: toPreviewImageUrl(state.settings.qrUrl || ""),
        telegramConfigured: Boolean(
          process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID
        ),
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(req: Request) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const updated = await mutateState((state) => {
      if (body.appTitle !== undefined)
        state.settings.appTitle = String(body.appTitle).trim() || "SLF Halaqah Tracker";
      if (body.defaultFeePerPerson !== undefined) {
        const fee = Number(body.defaultFeePerPerson);
        if (!isNaN(fee) && fee >= 0) state.settings.defaultFeePerPerson = fee;
      }
      if (body.bankName !== undefined) state.settings.bankName = String(body.bankName).trim();
      if (body.accountName !== undefined)
        state.settings.accountName = String(body.accountName).trim();
      if (body.accountNum !== undefined)
        state.settings.accountNum = String(body.accountNum).trim();
      if (body.qrUrl !== undefined) state.settings.qrUrl = String(body.qrUrl).trim();
      if (typeof body.telegramEnabled === "boolean")
        state.settings.telegramEnabled = body.telegramEnabled;
      if (body.webAppUrl !== undefined)
        state.settings.webAppUrl = String(body.webAppUrl).trim();
      if (body.sheetSyncWebhookUrl !== undefined)
        state.settings.sheetSyncWebhookUrl = String(body.sheetSyncWebhookUrl).trim();
      if (body.sheetSyncSecret !== undefined)
        state.settings.sheetSyncSecret = String(body.sheetSyncSecret).trim();

      return { ...state.settings };
    });

    return NextResponse.json({
      success: true,
      settings: {
        ...updated,
        qrImageUrl: toPreviewImageUrl(updated.qrUrl || ""),
      },
      message: "บันทึกการตั้งค่าระบบเรียบร้อยแล้ว",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถบันทึกการตั้งค่าได้";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function POST(req: Request) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || "");
    const state = await readState(true);

    if (action === "test_telegram") {
      const res = await sendTelegramMessage(
        `✅ <b>ทดสอบการเชื่อมต่อ SLF Halaqah Tracker v2</b>\nระบบพร้อมส่งแจ้งเตือนแล้วครับ (ทดสอบโดย: ${admin.nickname})`,
        state,
        true
      );
      if (!res.sent) {
        return NextResponse.json(
          { error: res.error || "ส่งข้อความไม่สำเร็จ กรุณาตรวจสอบ Token" },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        message: "ส่งข้อความทดสอบเข้า Telegram เรียบร้อยแล้ว!",
      });
    }

    if (action === "run_daily_reminder") {
      const res = await runDailyReminderNotification(state);
      return NextResponse.json({
        success: true,
        result: res,
        message: res.sent
          ? `ส่งแจ้งเตือนรายวันแล้ว (${res.action})`
          : `วันนี้ยังไม่มีเงื่อนไขแจ้งเตือน (${res.action})`,
      });
    }

    if (action === "export_backup") {
      const sanitized = {
        ...state,
        members: state.members.map(({ passwordHash: _ignored, ...m }) => m),
      };
      return NextResponse.json({ success: true, backup: sanitized });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
