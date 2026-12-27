import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  getBangkokTimestamp,
  mutateState,
  readState,
  roundMoney,
  toPreviewImageUrl,
} from "@/lib/store";
import { mirrorToGoogleSheet } from "@/lib/sheet-mirror";

export const dynamic = "force-dynamic";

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
          return { record: { ...existingFee }, stateSnapshot: state, replaced: true };
        }
      }

      const id = `FIN-${Date.now().toString(36).toUpperCase()}-${Math.random()
        .toString(36)
        .slice(2, 5)
        .toUpperCase()}`;
      const record = {
        id,
        date: getBangkokTimestamp(),
        itemName,
        type: type as "รายรับ" | "รายจ่าย",
        amount,
        sessionId,
        slipUrl,
      };
      state.finance.unshift(record);
      return { record, stateSnapshot: state, replaced: false };
    });

    await mirrorToGoogleSheet(res.stateSnapshot, "add_finance", {
      record: res.record,
    });

    return NextResponse.json({
      success: true,
      record: res.record,
      message: res.replaced
        ? "อัปเดตรายการเก็บเงินผู้เข้าร่วมเดิมเรียบร้อยแล้ว"
        : "บันทึกรายการการเงินเรียบร้อยแล้ว",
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
      if (body.itemName !== undefined) rec.itemName = String(body.itemName).trim();
      if (body.type === "รายรับ" || body.type === "รายจ่าย") rec.type = body.type;
      if (body.amount !== undefined) rec.amount = roundMoney(Number(body.amount) || 0);
      if (body.sessionId !== undefined) rec.sessionId = Number(body.sessionId) || 0;
      if (typeof body.slipUrl === "string") rec.slipUrl = body.slipUrl.trim();
      return { record: { ...rec }, stateSnapshot: state };
    });

    await mirrorToGoogleSheet(res.stateSnapshot, "update_finance", {
      record: res.record,
    });

    return NextResponse.json({
      success: true,
      record: res.record,
      message: "แก้ไขรายการการเงินเรียบร้อยแล้ว",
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

    await mutateState((state) => {
      const idx = state.finance.findIndex((f) => f.id === id);
      if (idx === -1) throw new Error("ไม่พบรายการการเงินนี้");
      state.finance.splice(idx, 1);
    });

    return NextResponse.json({
      success: true,
      message: "ลบรายการการเงินเรียบร้อยแล้ว",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถลบรายการได้";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
