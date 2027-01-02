import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  getBangkokTimestamp,
  mutateState,
  readState,
  toPreviewImageUrl,
} from "@/lib/store";
import { notifyRegistrationUpdate } from "@/lib/telegram";
import { mirrorToGoogleSheet } from "@/lib/sheet-mirror";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const sessionId = Number(url.searchParams.get("sessionId"));
  const memberId = String(url.searchParams.get("memberId") || "").trim();
  if (!sessionId || !memberId) {
    return NextResponse.json({ registered: false, slipUrl: "", slipPreviewUrl: "" });
  }

  const [state, adminSession] = await Promise.all([
    readState(true),
    getAdminSession(),
  ]);
  const existing = state.attendance.find(
    (a) => a.sessionId === sessionId && a.memberId === memberId
  );
  if (!existing) {
    return NextResponse.json({
      registered: false,
      hasSlip: false,
      slipUrl: "",
      slipPreviewUrl: "",
    });
  }
  const isAdmin = Boolean(adminSession);
  return NextResponse.json({
    registered: true,
    id: existing.id,
    hasSlip: Boolean(existing.slipUrl),
    slipUrl: isAdmin ? existing.slipUrl || "" : "",
    slipPreviewUrl: isAdmin ? toPreviewImageUrl(existing.slipUrl || "") : "",
    attended: existing.attended,
    timestamp: existing.timestamp,
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const sessionId = Number(body.sessionId);
    const memberId = String(body.memberId || "").trim();
    const slipUrl = String(body.slipUrl || "").trim();
    const mode = String(body.mode || "register"); // "register" | "late_slip"
    const slipRef = String(body.slipRef || "").trim();
    const slipSender = String(body.slipSender || "").trim();
    const slipTransferTime = String(body.slipTransferTime || "").trim();
    const rawSlipAmount = body.slipAmount;
    const slipAmount =
      rawSlipAmount !== undefined && rawSlipAmount !== null && rawSlipAmount !== ""
        ? Number(rawSlipAmount)
        : null;
    const validSlipAmount =
      slipAmount !== null && !isNaN(slipAmount) && slipAmount > 0
        ? Math.round(slipAmount * 100) / 100
        : null;

    if (!sessionId || isNaN(sessionId) || !memberId) {
      return NextResponse.json(
        { success: false, message: "ข้อมูลรอบฮลก. หรือรหัสสมาชิกไม่ครบถ้วน" },
        { status: 400 }
      );
    }

    if (mode === "late_slip" && !slipUrl) {
      return NextResponse.json(
        { success: false, message: "กรุณาแนบรูปสลิปโอนเงิน" },
        { status: 400 }
      );
    }

    const result = await mutateState((state) => {
      const session = state.sessions.find((s) => s.id === sessionId);
      if (!session) {
        throw new Error("ไม่พบฮาลาเกาะห์รอบนี้ในระบบ");
      }
      const member = state.members.find((m) => m.id === memberId);
      if (!member) {
        throw new Error("ไม่พบข้อมูลสมาชิกในระบบ");
      }

      const timestamp = getBangkokTimestamp();
      const existing = state.attendance.find(
        (a) => a.sessionId === sessionId && a.memberId === memberId
      );

      // Detect if another attendee in this session already attached the same slip (allowed — group transfer!)
      const sharedWith = state.attendance
        .filter(
          (a) =>
            a.sessionId === sessionId &&
            a.memberId !== memberId &&
            ((slipRef && a.slipRef && a.slipRef.toLowerCase() === slipRef.toLowerCase()) ||
              (slipUrl && a.slipUrl && a.slipUrl === slipUrl))
        )
        .map((a) => a.nickname || a.memberId);

      if (existing) {
        existing.timestamp = timestamp;
        if (slipUrl) existing.slipUrl = slipUrl;
        if (validSlipAmount !== null) existing.slipAmount = validSlipAmount;
        if (slipRef) existing.slipRef = slipRef;
        if (slipSender) existing.slipSender = slipSender;
        if (slipTransferTime) existing.slipTransferTime = slipTransferTime;
        existing.nickname = member.nickname || member.name;
        return {
          updated: true,
          sharedWith,
          record: { ...existing },
          stateSnapshot: state,
        };
      }

      const newRecord = {
        id: `ATT-${sessionId}-${memberId}`,
        sessionId,
        timestamp,
        memberId,
        nickname: member.nickname || member.name,
        attended: false,
        slipUrl,
        ...(validSlipAmount !== null ? { slipAmount: validSlipAmount } : {}),
        ...(slipRef ? { slipRef } : {}),
        ...(slipSender ? { slipSender } : {}),
        ...(slipTransferTime ? { slipTransferTime } : {}),
      };
      state.attendance.unshift(newRecord);
      return {
        updated: false,
        sharedWith,
        record: { ...newRecord },
        stateSnapshot: state,
      };
    });

    // Fire Telegram + optional Sheet mirror non-blocking (awaited safely with timeout)
    await Promise.allSettled([
      notifyRegistrationUpdate(result.stateSnapshot, sessionId),
      mirrorToGoogleSheet(result.stateSnapshot, "registration", {
        record: result.record,
      }),
    ]);

    const sharedNote =
      result.sharedWith.length > 0
        ? ` (ใช้สลิปร่วมกับ ${result.sharedWith.join(", ")} — ระบบไม่นับยอดซ้ำให้)`
        : "";
    const message =
      (mode === "late_slip"
        ? "อัปโหลดและยืนยันสลิปเรียบร้อยแล้ว!"
        : result.updated
        ? "อัปเดตข้อมูลการลงชื่อสำเร็จ!"
        : "ลงชื่อเข้าร่วมสำเร็จ!") + sharedNote;

    return NextResponse.json({
      success: true,
      message,
      sharedWith: result.sharedWith,
      record: result.record,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการบันทึก";
    return NextResponse.json({ success: false, message: msg }, { status: 400 });
  }
}
