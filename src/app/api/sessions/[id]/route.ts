import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  computeSessionSlipIncome,
  formatYYYYMMDDToDisplay,
  getDayNameTH,
  getSlipGroupKey,
  readState,
  toPreviewImageUrl,
} from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const sessionId = Number(id);
    if (!sessionId || isNaN(sessionId)) {
      return NextResponse.json({ error: "รหัสรอบไม่ถูกต้อง" }, { status: 400 });
    }

    const [state, adminSession] = await Promise.all([
      readState(true),
      getAdminSession(),
    ]);
    const session = state.sessions.find((s) => s.id === sessionId);
    if (!session) {
      return NextResponse.json({ error: "ไม่พบข้อมูลรอบนี้" }, { status: 404 });
    }

    const memberMap = new Map(state.members.map((m) => [m.id, m]));
    const isAdmin = Boolean(adminSession);
    const fee = Number(state.settings.defaultFeePerPerson) || 30;
    const rawAttendees = state.attendance.filter((a) => a.sessionId === sessionId);
    const slipCalc = computeSessionSlipIncome(rawAttendees, fee);

    const attendees = rawAttendees.map((a) => {
      const mem = memberMap.get(a.memberId);
      const key = getSlipGroupKey(a);
      const sharedNames = (slipCalc.sharedMap.get(key) || []).filter(
        (n) => n !== (a.nickname || a.id)
      );
      return {
        id: a.id,
        sessionId: a.sessionId,
        memberId: a.memberId,
        name: a.isGuest
          ? `${a.nickname} (แขก)`
          : mem
          ? `${mem.name} (${mem.nickname})`
          : a.nickname || a.memberId,
        realName: a.isGuest ? a.nickname : mem?.name || "-",
        nickname: a.nickname || mem?.nickname || "-",
        facebook: isAdmin ? (a.isGuest ? "แขกพิเศษ" : mem?.facebook || "-") : "-",
        attended: a.attended,
        timestamp: a.timestamp,
        isGuest: Boolean(a.isGuest),
        hasSlip: Boolean(a.slipUrl),
        slipUrl: isAdmin ? a.slipUrl || "" : "",
        slipPreviewUrl: isAdmin ? toPreviewImageUrl(a.slipUrl || "") : "",
        slipAmount: isAdmin ? a.slipAmount ?? null : undefined,
        slipRef: isAdmin ? a.slipRef || "" : "",
        isSharedSlip: slipCalc.sharedKeys.has(key),
        sharedWith: isAdmin ? sharedNames : [],
      };
    });

    const financeItems = state.finance
      .filter((f) => f.sessionId === sessionId)
      .map((f) => ({
        ...f,
        slipPreviewUrl: toPreviewImageUrl(f.slipUrl || ""),
      }));

    const incomes = financeItems.filter((f) => f.type === "รายรับ");
    const expenses = financeItems.filter((f) => f.type === "รายจ่าย");

    // Previous session balance
    const sortedAsc = [...state.sessions].sort((a, b) => a.id - b.id);
    const idx = sortedAsc.findIndex((s) => s.id === sessionId);
    const prevSession = idx > 0 ? sortedAsc[idx - 1] : null;
    const prevBalance = prevSession ? Number(prevSession.balance) || 0 : 0;

    return NextResponse.json(
      {
        session: {
          ...session,
          dateDisplay: formatYYYYMMDDToDisplay(session.date),
          dayName: getDayNameTH(session.date),
        },
        attendees,
        incomes,
        expenses,
        prevBalance,
        computedSlipIncome: slipCalc.total,
        defaultFeePerPerson: fee,
        isAdmin: Boolean(adminSession),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/sessions/[id]]", err);
    return NextResponse.json(
      { error: "ไม่สามารถโหลดรายละเอียดรอบนี้ได้" },
      { status: 500 }
    );
  }
}
