import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { buildPublicDashboard, readState } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [state, adminSession] = await Promise.all([
      readState(true),
      getAdminSession(),
    ]);
    const dashboard = buildPublicDashboard(state, Boolean(adminSession));
    return NextResponse.json(
      {
        ...dashboard,
        adminSession: adminSession
          ? {
              memberId: adminSession.memberId,
              name: adminSession.name,
              nickname: adminSession.nickname,
            }
          : null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/dashboard]", err);
    return NextResponse.json(
      { error: "ไม่สามารถโหลดข้อมูลระบบได้" },
      { status: 500 }
    );
  }
}
