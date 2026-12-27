import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getAdminSession();
  return NextResponse.json({
    authenticated: Boolean(session),
    admin: session
      ? {
          memberId: session.memberId,
          name: session.name,
          nickname: session.nickname,
        }
      : null,
  });
}
