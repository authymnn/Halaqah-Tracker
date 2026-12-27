import { NextResponse } from "next/server";
import { mutateState } from "@/lib/store";
import { mirrorToGoogleSheet } from "@/lib/sheet-mirror";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = String(body.name || "").trim();
    const nickname = String(body.nickname || "").trim();
    const facebook = String(body.facebook || "").trim();

    if (!name || !nickname) {
      return NextResponse.json(
        { success: false, message: "กรุณากรอกชื่อและชื่อเล่นให้ครบถ้วน" },
        { status: 400 }
      );
    }

    const result = await mutateState((state) => {
      let maxNum = 0;
      for (const m of state.members) {
        if (m.id.startsWith("H")) {
          const n = parseInt(m.id.slice(1), 10);
          if (!isNaN(n) && n > maxNum) maxNum = n;
        }
      }
      const newId = `H${String(maxNum + 1).padStart(3, "0")}`;
      const newMember = {
        id: newId,
        name,
        nickname,
        facebook,
        isAdmin: false,
      };
      state.members.push(newMember);
      return { member: newMember, stateSnapshot: state };
    });

    await mirrorToGoogleSheet(result.stateSnapshot, "new_member", {
      member: result.member,
    });

    return NextResponse.json({
      success: true,
      member: result.member,
      message: `ลงทะเบียนสมาชิกใหม่สำเร็จ (${result.member.id})`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ไม่สามารถลงทะเบียนได้";
    return NextResponse.json({ success: false, message: msg }, { status: 400 });
  }
}
