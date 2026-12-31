import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import {
  mutateState,
  recalculateBalancesFrom,
  roundMoney,
} from "@/lib/store";
import { notifyNewSession, notifyWrapUp } from "@/lib/telegram";
import { mirrorToGoogleSheet } from "@/lib/sheet-mirror";
import type { HalaqahSession } from "@/types/halaqah";

export async function POST(req: Request) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const sessionNo = Number(body.sessionNo);
    const date = String(body.date || "").trim();
    const startTime = String(body.startTime || "20:30").trim();
    const endTime = String(body.endTime || "22:00").trim();
    const location = String(body.location || "").trim();
    const book = String(body.book || "").trim();
    const bookLink = String(body.bookLink || "").trim();
    const sendTelegram = body.sendTelegram !== false;

    if (!sessionNo || isNaN(sessionNo) || !date || !location || !book) {
      return NextResponse.json(
        { error: "กรุณากรอกข้อมูลครั้งที่ วันที่ สถานที่ และหนังสือให้ครบถ้วน" },
        { status: 400 }
      );
    }

    const result = await mutateState((state) => {
      if (state.sessions.some((s) => s.id === sessionNo)) {
        throw new Error(`ฮาลาเกาะห์ครั้งที่ ${sessionNo} มีอยู่ในระบบแล้ว`);
      }

      const prevSorted = [...state.sessions].sort((a, b) => b.id - a.id);
      const last = prevSorted[0] || null;
      let startPage: number | null =
        body.startPage !== undefined && body.startPage !== "" && body.startPage !== null
          ? Number(body.startPage)
          : null;
      if (
        startPage === null &&
        last &&
        last.book === book &&
        last.endPage !== null
      ) {
        startPage = last.endPage + 1;
      }

      const newSession: HalaqahSession = {
        id: sessionNo,
        date,
        startTime,
        endTime,
        location,
        book,
        bookLink,
        startPage,
        endPage: null,
        totalPages: null,
        legacyRegistered: 0,
        legacyAttended: 0,
        income: 0,
        expense: 0,
        balance: last ? Number(last.balance) || 0 : 0,
        isWrappedUp: false,
      };
      state.sessions.unshift(newSession);
      return { session: newSession, stateSnapshot: state };
    });

    const bgTasks: Promise<unknown>[] = [
      mirrorToGoogleSheet(result.stateSnapshot, "create_session", {
        session: result.session,
      }),
    ];
    if (sendTelegram) {
      bgTasks.push(notifyNewSession(result.stateSnapshot, result.session));
    }
    await Promise.allSettled(bgTasks);

    return NextResponse.json({
      success: true,
      session: result.session,
      message: `สร้างฮาลาเกาะห์ครั้งที่ ${result.session.id} เรียบร้อยแล้ว`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถสร้างรอบใหม่ได้";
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
    const action = String(body.action || "update"); // "update" | "wrapup" | "reopen"
    const sessionId = Number(body.id ?? body.sessionId);

    if (!sessionId || isNaN(sessionId)) {
      return NextResponse.json({ error: "รหัสรอบไม่ถูกต้อง" }, { status: 400 });
    }

    if (action === "reopen") {
      const res = await mutateState((state) => {
        const s = state.sessions.find((item) => item.id === sessionId);
        if (!s) throw new Error("ไม่พบรอบนี้");
        s.isWrappedUp = false;
        return { session: { ...s }, stateSnapshot: state };
      });
      await mirrorToGoogleSheet(res.stateSnapshot, "update_session", {
        session: res.session,
      });
      return NextResponse.json({
        success: true,
        session: res.session,
        message: `เปิดรอบครั้งที่ ${sessionId} กลับมาแก้ไขเรียบร้อยแล้ว`,
      });
    }

    if (action === "wrapup") {
      const sendTelegram = body.sendTelegram !== false;
      const res = await mutateState((state) => {
        const s = state.sessions.find((item) => item.id === sessionId);
        if (!s) throw new Error("ไม่พบรอบนี้");

        if (body.date) s.date = String(body.date).trim();
        if (body.startTime !== undefined) s.startTime = String(body.startTime).trim();
        if (body.endTime !== undefined) s.endTime = String(body.endTime).trim();
        if (body.location !== undefined && String(body.location).trim()) {
          s.location = String(body.location).trim();
        }
        if (body.book !== undefined && String(body.book).trim()) {
          s.book = String(body.book).trim();
        }
        if (body.bookLink !== undefined) s.bookLink = String(body.bookLink).trim();

        const startPage =
          body.startPage !== "" && body.startPage !== null && body.startPage !== undefined
            ? Number(body.startPage)
            : null;
        const endPage =
          body.endPage !== "" && body.endPage !== null && body.endPage !== undefined
            ? Number(body.endPage)
            : null;
        s.startPage = startPage;
        s.endPage = endPage;
        s.totalPages =
          startPage !== null && endPage !== null && endPage >= startPage
            ? endPage - startPage + 1
            : body.totalPages
            ? Number(body.totalPages)
            : null;

        // Update attendance statuses by stable ID
        if (Array.isArray(body.attendees)) {
          const statusById = new Map<string, boolean>();
          for (const item of body.attendees) {
            if (item && item.id) {
              statusById.set(String(item.id), Boolean(item.attended));
            }
          }
          for (const att of state.attendance) {
            if (att.sessionId === sessionId && statusById.has(att.id)) {
              att.attended = Boolean(statusById.get(att.id));
            }
          }
        }

        const roundInc = roundMoney(Number(body.totalIncome) || 0);
        const roundExp = roundMoney(Number(body.totalExpense) || 0);

        const sortedAsc = [...state.sessions].sort((a, b) => a.id - b.id);
        const idx = sortedAsc.findIndex((item) => item.id === sessionId);
        const prevBal = idx > 0 ? Number(sortedAsc[idx - 1].balance) || 0 : 0;

        s.income = roundInc;
        s.expense = roundExp;
        s.balance = roundMoney(prevBal + roundInc - roundExp);
        s.isWrappedUp = true;

        recalculateBalancesFrom(state, sessionId);

        const sessionAtt = state.attendance.filter((a) => a.sessionId === sessionId);
        return {
          session: { ...s },
          prevBal,
          registeredCount: sessionAtt.length || s.legacyRegistered,
          attendedCount: sessionAtt.length
            ? sessionAtt.filter((a) => a.attended).length
            : s.legacyAttended,
          stateSnapshot: state,
        };
      });

      const bgTasks: Promise<unknown>[] = [
        mirrorToGoogleSheet(res.stateSnapshot, "wrapup_session", {
          session: res.session,
        }),
        mirrorToGoogleSheet(res.stateSnapshot, "bulk_attendance", {
          records: res.stateSnapshot.attendance.filter(
            (a) => a.sessionId === sessionId
          ),
        }),
      ];
      if (sendTelegram) {
        bgTasks.push(
          notifyWrapUp(
            res.stateSnapshot,
            res.session,
            res.prevBal,
            res.registeredCount,
            res.attendedCount
          )
        );
      }
      await Promise.allSettled(bgTasks);

      return NextResponse.json({
        success: true,
        session: res.session,
        message: `สรุปผลฮาลาเกาะห์ครั้งที่ ${sessionId} เรียบร้อยแล้ว`,
      });
    }

    // Standard full edit of any session (past or current)
    const recalcFollowing = body.recalculateFollowing !== false;
    const res = await mutateState((state) => {
      const s = state.sessions.find((item) => item.id === sessionId);
      if (!s) throw new Error("ไม่พบรอบนี้");

      if (body.date !== undefined) s.date = String(body.date).trim();
      if (body.startTime !== undefined) s.startTime = String(body.startTime).trim();
      if (body.endTime !== undefined) s.endTime = String(body.endTime).trim();
      if (body.location !== undefined) s.location = String(body.location).trim() || "-";
      if (body.book !== undefined) s.book = String(body.book).trim() || "-";
      if (body.bookLink !== undefined) s.bookLink = String(body.bookLink).trim();

      if (body.startPage !== undefined) {
        s.startPage =
          body.startPage === "" || body.startPage === null
            ? null
            : Number(body.startPage);
      }
      if (body.endPage !== undefined) {
        s.endPage =
          body.endPage === "" || body.endPage === null
            ? null
            : Number(body.endPage);
      }
      if (s.startPage !== null && s.endPage !== null && s.endPage >= s.startPage) {
        s.totalPages = s.endPage - s.startPage + 1;
      } else if (body.totalPages !== undefined) {
        s.totalPages =
          body.totalPages === "" || body.totalPages === null
            ? null
            : Number(body.totalPages);
      }

      if (body.income !== undefined) s.income = roundMoney(Number(body.income) || 0);
      if (body.expense !== undefined) s.expense = roundMoney(Number(body.expense) || 0);
      if (body.isWrappedUp !== undefined) s.isWrappedUp = Boolean(body.isWrappedUp);

      if (body.balance !== undefined && body.manualBalance === true) {
        s.balance = roundMoney(Number(body.balance) || 0);
        if (recalcFollowing) {
          recalculateBalancesFrom(state, sessionId + 1);
        }
      } else if (recalcFollowing) {
        recalculateBalancesFrom(state, sessionId);
      }

      return { session: { ...s }, stateSnapshot: state };
    });

    await mirrorToGoogleSheet(res.stateSnapshot, "update_session", {
      session: res.session,
    });

    return NextResponse.json({
      success: true,
      session: res.session,
      message: `บันทึกการแก้ไขครั้งที่ ${sessionId} เรียบร้อยแล้ว`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถแก้ไขข้อมูลรอบได้";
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
    const sessionId = Number(url.searchParams.get("id"));
    if (!sessionId || isNaN(sessionId)) {
      return NextResponse.json({ error: "รหัสรอบไม่ถูกต้อง" }, { status: 400 });
    }

    const res = await mutateState((state) => {
      const idx = state.sessions.findIndex((s) => s.id === sessionId);
      if (idx === -1) throw new Error("ไม่พบรอบนี้");
      state.sessions.splice(idx, 1);
      state.attendance = state.attendance.filter((a) => a.sessionId !== sessionId);
      state.finance = state.finance.filter((f) => f.sessionId !== sessionId);
      return { stateSnapshot: state };
    });

    await mirrorToGoogleSheet(res.stateSnapshot, "delete_session", {
      sessionId,
    });

    return NextResponse.json({
      success: true,
      message: `ลบฮาลาเกาะห์ครั้งที่ ${sessionId} เรียบร้อยแล้ว`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถลบรอบนี้ได้";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
