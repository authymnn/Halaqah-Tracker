import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  getBangkokTimestamp,
  mutateState,
  readState,
  recalculateBalancesFrom,
  roundMoney,
  toPreviewImageUrl,
} from "@/lib/store";
import { mirrorToGoogleSheet } from "@/lib/sheet-mirror";
import type { FinanceRecord, HalaqahState } from "@/types/halaqah";

export const dynamic = "force-dynamic";

function applyFinanceDeltaToWrappedSession(
  state: HalaqahState,
  sessionId: number,
  type: "รายรับ" | "รายจ่าย",
  deltaAmount: number
): void {
  if (!sessionId || !deltaAmount) return;
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session || !session.isWrappedUp) return;

  if (type === "รายจ่าย") {
    session.expense = Math.max(0, roundMoney((Number(session.expense) || 0) + deltaAmount));
  } else {
    session.income = Math.max(0, roundMoney((Number(session.income) || 0) + deltaAmount));
  }
}

function syncWrappedSessionFeeIncome(
  state: HalaqahState,
  sessionId: number,
  newFeeAmount: number
): void {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session || !session.isWrappedUp) return;
  const otherIncomes = state.finance
    .filter(
      (f) =>
        f.sessionId === sessionId &&
        f.type === "รายรับ" &&
        !f.itemName.includes("เก็บเงิน")
    )
    .reduce((acc, f) => acc + (Number(f.amount) || 0), 0);
  session.income = roundMoney(newFeeAmount + otherIncomes);
}

export async function GET(req: Request) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const sessionParam = url.searchParams.get("sessionId");
  const state = await readState(true);

  let items = state.finance;
  if (sessionParam && sessionParam !== "all") {
    const sid = Number(sessionParam);
    items = items.filter((f) => f.sessionId === sid);
  }

  return NextResponse.json(
    {
      records: items.map((f) => ({
        ...f,
        slipPreviewUrl: toPreviewImageUrl(f.slipUrl || ""),
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: Request) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const type = body.type === "รายรับ" ? "รายรับ" : "รายจ่าย";
    const itemName = String(body.itemName || "").trim();
    const amount = roundMoney(Number(body.amount));
    const sessionId = Number(body.sessionId) || 0;
    const slipUrl = String(body.slipUrl || "").trim();
    const replaceMatchingFee = Boolean(body.replaceMatchingFee);

    if (!itemName || isNaN(amount) || amount <= 0) {
      return NextResponse.json(
        { error: "กรุณากรอกชื่อรายการและจำนวนเงินที่มากกว่า 0" },
        { status: 400 }
      );
    }

    const res = await mutateState((state) => {
      if (replaceMatchingFee && type === "รายรับ" && sessionId > 0) {
        const existingFee = state.finance.find(
          (f) =>
            f.sessionId === sessionId &&
            f.type === "รายรับ" &&
            f.itemName.includes("เก็บเงิน")
        );
        if (existingFee) {
          existingFee.itemName = itemName;
          existingFee.amount = amount;
          existingFee.date = getBangkokTimestamp();
          if (slipUrl) existingFee.slipUrl = slipUrl;
          syncWrappedSessionFeeIncome(state, sessionId, amount);
          recalculateBalancesFrom(state, sessionId);
          return { record: { ...existingFee }, stateSnapshot: state, replaced: true };
        }
      }

      const id = `FIN-${Date.now().toString(36).toUpperCase()}-${Math.random()
        .toString(36)
        .slice(2, 5)
        .toUpperCase()}`;
      const record: FinanceRecord = {
        id,
        date: getBangkokTimestamp(),
        itemName,
        type,
        amount,
        sessionId,
        slipUrl,
      };
      state.finance.unshift(record);

      // Keep wrapped-up session totals & running balances automatically in sync
      if (sessionId > 0) {
        if (replaceMatchingFee && type === "รายรับ" && itemName.includes("เก็บเงิน")) {
          syncWrappedSessionFeeIncome(state, sessionId, amount);
        } else {
          applyFinanceDeltaToWrappedSession(state, sessionId, type, amount);
        }
        recalculateBalancesFrom(state, sessionId);
      }

      return { record, stateSnapshot: state, replaced: false };
    });

    await mirrorToGoogleSheet(res.stateSnapshot, "add_finance", {
      record: res.record,
    });

    return NextResponse.json({
      success: true,
      record: res.record,
      message: res.replaced
        ? "อัปเดตรายการเก็บเงินผู้เข้าร่วมและยอดคงเหลือเรียบร้อยแล้ว"
        : "บันทึกรายการการเงินและอัปเดตยอดเรียบร้อยแล้ว",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถบันทึกรายการได้";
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
      return NextResponse.json({ error: "รหัสรายการไม่ถูกต้อง" }, { status: 400 });
    }

    const res = await mutateState((state) => {
      const rec = state.finance.find((f) => f.id === id);
      if (!rec) throw new Error("ไม่พบรายการการเงินนี้");

      const oldSessionId = rec.sessionId;
      const oldType = rec.type;
      const oldAmount = Number(rec.amount) || 0;

      if (body.itemName !== undefined) rec.itemName = String(body.itemName).trim();
      if (body.type === "รายรับ" || body.type === "รายจ่าย") rec.type = body.type;
      if (body.amount !== undefined) rec.amount = roundMoney(Number(body.amount) || 0);
      if (body.sessionId !== undefined) rec.sessionId = Number(body.sessionId) || 0;
      if (typeof body.slipUrl === "string") rec.slipUrl = body.slipUrl.trim();

      // Revert old delta & apply new delta on wrapped-up sessions
      applyFinanceDeltaToWrappedSession(state, oldSessionId, oldType, -oldAmount);
      applyFinanceDeltaToWrappedSession(state, rec.sessionId, rec.type, rec.amount);

      const minSid = Math.min(
        oldSessionId > 0 ? oldSessionId : Infinity,
        rec.sessionId > 0 ? rec.sessionId : Infinity
      );
      if (Number.isFinite(minSid)) {
        recalculateBalancesFrom(state, minSid);
      }

      return { record: { ...rec }, stateSnapshot: state };
    });

    await mirrorToGoogleSheet(res.stateSnapshot, "update_finance", {
      record: res.record,
    });

    return NextResponse.json({
      success: true,
      record: res.record,
      message: "แก้ไขรายการการเงินและคำนวณยอดใหม่เรียบร้อยแล้ว",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถแก้ไขรายการได้";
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
      return NextResponse.json({ error: "รหัสรายการไม่ถูกต้อง" }, { status: 400 });
    }

    const res = await mutateState((state) => {
      const idx = state.finance.findIndex((f) => f.id === id);
      if (idx === -1) throw new Error("ไม่พบรายการการเงินนี้");
      const [removed] = state.finance.splice(idx, 1);
      if (removed.sessionId > 0) {
        applyFinanceDeltaToWrappedSession(
          state,
          removed.sessionId,
          removed.type,
          -(Number(removed.amount) || 0)
        );
        recalculateBalancesFrom(state, removed.sessionId);
      }
      return { recordId: removed.id, stateSnapshot: state };
    });

    await mirrorToGoogleSheet(res.stateSnapshot, "delete_finance", {
      recordId: res.recordId,
    });

    return NextResponse.json({
      success: true,
      message: "ลบรายการการเงินและคำนวณยอดใหม่เรียบร้อยแล้ว",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถลบรายการได้";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
