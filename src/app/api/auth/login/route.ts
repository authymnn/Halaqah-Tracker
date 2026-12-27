import { NextResponse } from "next/server";
import { createAdminSessionCookie, hashPassword, verifyPassword } from "@/lib/auth";
import { mutateState, readState } from "@/lib/store";

function getBootstrapPassword(memberId: string): string | null {
  const raw = process.env.ADMIN_BOOTSTRAP_PASSWORDS || "";
  if (!raw) return null;
  try {
    if (raw.trim().startsWith("{")) {
      const parsed = JSON.parse(raw) as Record<string, string>;
      return parsed[memberId] ?? null;
    }
  } catch {
    // fall through to CSV parsing
  }
  for (const pair of raw.split(",")) {
    const idx = pair.indexOf(":");
    if (idx === -1) continue;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    if (k === memberId && v) return v;
  }
  return null;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const memberId = String(body.memberId || "").trim();
    const password = String(body.password || "");

    if (!memberId || !password) {
      return NextResponse.json(
        { success: false, message: "กรุณาเลือกผู้ดูแลและกรอกรหัสผ่าน" },
        { status: 400 }
      );
    }

    const state = await readState(true);
    const admin = state.members.find((m) => m.id === memberId && m.isAdmin);
    if (!admin) {
      return NextResponse.json(
        { success: false, message: "ไม่พบข้อมูลผู้ดูแลระบบนี้" },
        { status: 401 }
      );
    }

    let valid = verifyPassword(password, admin.passwordHash);
    let shouldPersistHash = false;

    if (!valid && !admin.passwordHash) {
      const bootPass = getBootstrapPassword(admin.id);
      if (bootPass && password === bootPass) {
        valid = true;
        shouldPersistHash = true;
      }
    }

    if (!valid) {
      return NextResponse.json(
        { success: false, message: "รหัสผ่านไม่ถูกต้อง" },
        { status: 401 }
      );
    }

    if (shouldPersistHash) {
      await mutateState((draft) => {
        const target = draft.members.find((m) => m.id === admin.id);
        if (target && !target.passwordHash) {
          target.passwordHash = hashPassword(password);
        }
      });
    }

    await createAdminSessionCookie({
      memberId: admin.id,
      name: admin.name,
      nickname: admin.nickname || admin.name,
    });

    return NextResponse.json({
      success: true,
      admin: {
        memberId: admin.id,
        name: admin.name,
        nickname: admin.nickname || admin.name,
      },
    });
  } catch (err) {
    console.error("[api/auth/login]", err);
    return NextResponse.json(
      { success: false, message: "เกิดข้อผิดพลาดในการเข้าสู่ระบบ" },
      { status: 500 }
    );
  }
}
