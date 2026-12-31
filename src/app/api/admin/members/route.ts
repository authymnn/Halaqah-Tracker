import { NextResponse } from "next/server";
import { getAdminSession, hashPassword } from "@/lib/auth";
import { mutateState, readState } from "@/lib/store";
import { mirrorToGoogleSheet } from "@/lib/sheet-mirror";

export const dynamic = "force-dynamic";

export async function GET() {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const state = await readState(true);
  const attCount = new Map<string, number>();
  for (const a of state.attendance) {
    if (a.attended) {
      attCount.set(a.memberId, (attCount.get(a.memberId) || 0) + 1);
    }
  }

  return NextResponse.json(
    {
      members: state.members.map(({ passwordHash: _ignored, ...m }) => ({
        ...m,
        totalAttended: attCount.get(m.id) || 0,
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
    const name = String(body.name || "").trim();
    const nickname = String(body.nickname || "").trim();
    const facebook = String(body.facebook || "").trim();
    const isAdmin = Boolean(body.isAdmin);
    const password = String(body.password || "").trim();

    if (!name || !nickname) {
      return NextResponse.json(
        { error: "กรุณากรอกชื่อและชื่อเล่นให้ครบถ้วน" },
        { status: 400 }
      );
    }
    if (isAdmin && password.length < 4) {
      return NextResponse.json(
        { error: "รหัสผ่านแอดมินต้องมีอย่างน้อย 4 ตัวอักษร" },
        { status: 400 }
      );
    }

    const res = await mutateState((state) => {
      let maxNum = 0;
      for (const m of state.members) {
        if (m.id.startsWith("H")) {
          const n = parseInt(m.id.slice(1), 10);
          if (!isNaN(n) && n > maxNum) maxNum = n;
        }
      }
      const id = `H${String(maxNum + 1).padStart(3, "0")}`;
      const member = {
        id,
        name,
        nickname,
        facebook,
        isAdmin,
        passwordHash: isAdmin ? hashPassword(password) : undefined,
      };
      state.members.push(member);
      const { passwordHash: _ignored, ...safe } = member;
      return { member: safe, stateSnapshot: state };
    });

    await mirrorToGoogleSheet(res.stateSnapshot, "new_member", {
      member: res.member,
    });

    return NextResponse.json({
      success: true,
      member: res.member,
      message: `เพิ่มสมาชิก ${res.member.id} เรียบร้อยแล้ว`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถเพิ่มสมาชิกได้";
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
      return NextResponse.json({ error: "รหัสสมาชิกไม่ถูกต้อง" }, { status: 400 });
    }

    const res = await mutateState((state) => {
      const m = state.members.find((item) => item.id === id);
      if (!m) throw new Error("ไม่พบสมาชิกนี้");

      if (body.name !== undefined) m.name = String(body.name).trim();
      if (body.nickname !== undefined) {
        m.nickname = String(body.nickname).trim();
        // Keep attendance nickname consistent
        for (const a of state.attendance) {
          if (a.memberId === id) a.nickname = m.nickname || m.name;
        }
      }
      if (body.facebook !== undefined) m.facebook = String(body.facebook).trim();

      if (typeof body.isAdmin === "boolean") {
        // Prevent removing the last admin
        if (!body.isAdmin && m.isAdmin) {
          const otherAdmins = state.members.filter((x) => x.isAdmin && x.id !== id);
          if (otherAdmins.length === 0) {
            throw new Error("ต้องมีผู้ดูแลระบบอย่างน้อย 1 คน");
          }
        }
        m.isAdmin = body.isAdmin;
        if (!m.isAdmin) {
          m.passwordHash = undefined;
        }
      }

      if (body.newPassword && String(body.newPassword).trim().length > 0) {
        const pwd = String(body.newPassword).trim();
        if (pwd.length < 4) {
          throw new Error("รหัสผ่านต้องมีอย่างน้อย 4 ตัวอักษร");
        }
        m.passwordHash = hashPassword(pwd);
        m.isAdmin = true;
      }

      if (m.isAdmin && !m.passwordHash) {
        throw new Error("กรุณาตั้งรหัสผ่านสำหรับสิทธิ์แอดมิน");
      }

      const { passwordHash: _ignored, ...safe } = m;
      return { member: safe, stateSnapshot: state };
    });

    await mirrorToGoogleSheet(res.stateSnapshot, "update_member", {
      member: res.member,
    });

    return NextResponse.json({
      success: true,
      member: res.member,
      message: `แก้ไขข้อมูล ${res.member.nickname || res.member.name} เรียบร้อยแล้ว`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถแก้ไขข้อมูลสมาชิกได้";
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
      return NextResponse.json({ error: "รหัสสมาชิกไม่ถูกต้อง" }, { status: 400 });
    }

    const res = await mutateState((state) => {
      const m = state.members.find((item) => item.id === id);
      if (!m) throw new Error("ไม่พบสมาชิกนี้");
      if (m.id === admin.memberId) {
        throw new Error("ไม่สามารถลบบัญชีแอดมินที่กำลังใช้งานอยู่ได้");
      }
      state.members = state.members.filter((item) => item.id !== id);
      return { stateSnapshot: state };
    });

    await mirrorToGoogleSheet(res.stateSnapshot, "delete_member", {
      memberId: id,
    });

    return NextResponse.json({
      success: true,
      message: `ลบสมาชิก ${id} เรียบร้อยแล้ว`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถลบสมาชิกได้";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
