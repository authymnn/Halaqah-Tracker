import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getBangkokTimestamp, mutateState } from "@/lib/store";
import { mirrorToGoogleSheet } from "@/lib/sheet-mirror";

export async function POST(req: Request) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || "add");

    if (action === "check_all_with_slip") {
      const sessionId = Number(body.sessionId);
      if (!sessionId) {
        return NextResponse.json({ error: "รหัสรอบไม่ถูกต้อง" }, { status: 400 });
      }
      const res = await mutateState((state) => {
        const updatedRecords = [];
        for (const a of state.attendance) {
          if (a.sessionId === sessionId && a.slipUrl && !a.attended) {
            a.attended = true;
            updatedRecords.push({ ...a });
          }
        }
        return { updatedRecords, stateSnapshot: state };
      });
      if (res.updatedRecords.length > 0) {
        await mirrorToGoogleSheet(res.stateSnapshot, "bulk_attendance", {
          records: res.updatedRecords,
        });
      }
      return NextResponse.json({
        success: true,
        updatedCount: res.updatedRecords.length,
        message: `เช็คชื่อผู้ที่แนบสลิปแล้วเพิ่ม ${res.updatedRecords.length} คน`,
      });
    }

    if (action === "add_guest") {
      const sessionId = Number(body.sessionId);
      const guestName = String(body.guestName || "").trim();
      const attended = body.attended !== false;
      const slipUrl = String(body.slipUrl || "").trim();
      const rawAmount = body.slipAmount;
      const parsedAmount =
        rawAmount !== undefined && rawAmount !== null && rawAmount !== ""
          ? Number(rawAmount)
          : null;
      const validAmount =
        parsedAmount !== null && !isNaN(parsedAmount) && parsedAmount > 0
          ? Math.round(parsedAmount * 100) / 100
          : null;

      if (!sessionId || !guestName) {
        return NextResponse.json(
          { error: "กรุณาระบุชื่อคนนอก/แขกพิเศษ" },
          { status: 400 }
        );
      }

      const res = await mutateState((state) => {
        const guestId = `GUEST-${Date.now().toString(36).toUpperCase().slice(-4)}${Math.random()
          .toString(36)
          .slice(2, 4)
          .toUpperCase()}`;
        const record = {
          id: `ATT-${sessionId}-${guestId}`,
          sessionId,
          timestamp: getBangkokTimestamp(),
          memberId: guestId,
          nickname: guestName,
          attended,
          slipUrl,
          isGuest: true,
          ...(validAmount !== null ? { slipAmount: validAmount } : {}),
        };
        state.attendance.unshift(record);
        return { record, stateSnapshot: state };
      });

      await mirrorToGoogleSheet(res.stateSnapshot, "registration", {
        record: res.record,
      });

      return NextResponse.json({
        success: true,
        record: res.record,
        message: `เพิ่ม "${guestName}" (แขกพิเศษ) เรียบร้อยแล้ว`,
      });
    }

    // Add walk-in member to session
    const sessionId = Number(body.sessionId);
    const memberId = String(body.memberId || "").trim();
    const attended = body.attended !== false;
    const slipUrl = String(body.slipUrl || "").trim();

    if (!sessionId || !memberId) {
      return NextResponse.json(
        { error: "กรุณาเลือกรอบและสมาชิกให้ครบถ้วน" },
        { status: 400 }
      );
    }

    const res = await mutateState((state) => {
      const member = state.members.find((m) => m.id === memberId);
      if (!member) throw new Error("ไม่พบสมาชิกนี้ในระบบ");
      const existing = state.attendance.find(
        (a) => a.sessionId === sessionId && a.memberId === memberId
      );
      if (existing) {
        existing.attended = attended;
        if (slipUrl) existing.slipUrl = slipUrl;
        return { record: { ...existing }, stateSnapshot: state, existed: true };
      }
      const record = {
        id: `ATT-${sessionId}-${memberId}`,
        sessionId,
        timestamp: getBangkokTimestamp(),
        memberId,
        nickname: member.nickname || member.name,
        attended,
        slipUrl,
      };
      state.attendance.unshift(record);
      return { record, stateSnapshot: state, existed: false };
    });

    await mirrorToGoogleSheet(res.stateSnapshot, "registration", {
      record: res.record,
    });

    return NextResponse.json({
      success: true,
      record: res.record,
      message: res.existed
        ? "อัปเดตรายชื่อผู้เข้าร่วมเรียบร้อยแล้ว"
        : "เพิ่มผู้เข้าร่วมหน้างานเรียบร้อยแล้ว",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถเพิ่มผู้เข้าร่วมได้";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "รหัสการลงชื่อไม่ถูกต้อง" }, { status: 400 });
    }

    const updated = await mutateState((state) => {
      const record = state.attendance.find((a) => a.id === id);
      if (!record) throw new Error("ไม่พบรายการลงชื่อนี้");
      if (typeof body.attended === "boolean") {
        record.attended = body.attended;
      }
      if (typeof body.slipUrl === "string") {
        record.slipUrl = body.slipUrl.trim();
      }
      if (typeof body.nickname === "string" && body.nickname.trim()) {
        record.nickname = body.nickname.trim();
      }
      if (body.slipAmount !== undefined) {
        if (body.slipAmount === "" || body.slipAmount === null) {
          record.slipAmount = null;
        } else {
          const n = Number(body.slipAmount);
          if (!isNaN(n) && n >= 0) record.slipAmount = Math.round(n * 100) / 100;
        }
      }
      if (typeof body.slipRef === "string") {
        record.slipRef = body.slipRef.trim();
      }
      return { record: { ...record }, stateSnapshot: state };
    });

    await mirrorToGoogleSheet(updated.stateSnapshot, "update_attendance", {
      record: updated.record,
    });

    return NextResponse.json({ success: true, record: updated.record });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถอัปเดตสถานะได้";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const url = new URL(req.url);
    const id = String(url.searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json({ error: "รหัสการลงชื่อไม่ถูกต้อง" }, { status: 400 });
    }

    const res = await mutateState((state) => {
      const idx = state.attendance.findIndex((a) => a.id === id);
      if (idx === -1) throw new Error("ไม่พบรายการลงชื่อนี้");
      const [removed] = state.attendance.splice(idx, 1);
      return { removed, stateSnapshot: state };
    });

    await mirrorToGoogleSheet(res.stateSnapshot, "delete_attendance", {
      sessionId: res.removed.sessionId,
      memberId: res.removed.memberId,
    });

    return NextResponse.json({
      success: true,
      message: "ลบรายชื่อออกจากรอบนี้เรียบร้อยแล้ว",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถลบรายชื่อได้";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
