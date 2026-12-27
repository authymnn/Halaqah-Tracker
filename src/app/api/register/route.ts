import { NextResponse } from "next/server";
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

  const state = await readState(true);
  const existing = state.attendance.find(
    (a) => a.sessionId === sessionId && a.memberId === memberId
  );
  if (!existing) {
    return NextResponse.json({ registered: false, slipUrl: "", slipPreviewUrl: "" });
  }
  return NextResponse.json({
    registered: true,
    id: existing.id,
    slipUrl: existing.slipUrl || "",
    slipPreviewUrl: toPreviewImageUrl(existing.slipUrl || ""),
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

      if (existing) {
        existing.timestamp = timestamp;
        if (slipUrl) existing.slipUrl = slipUrl;
        existing.nickname = member.nickname || member.name;
        return {
          updated: true,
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
      };
      state.attendance.unshift(newRecord);
      return {
        updated: false,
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

    const message =
      mode === "late_slip"
        ? "อัปโหลดและยืนยันสลิปเรียบร้อยแล้ว!"
        : result.updated
        ? "อัปเดตข้อมูลการลงชื่อสำเร็จ!"
        : "ลงชื่อเข้าร่วมสำเร็จ!";

    return NextResponse.json({
      success: true,
      message,
      record: result.record,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการบันทึก";
    return NextResponse.json({ success: false, message: msg }, { status: 400 });
  }
}
