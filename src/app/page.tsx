import { getAdminSession } from "@/lib/auth";
import { buildPublicDashboard, readState } from "@/lib/store";
import { HalaqahApp } from "@/components/HalaqahApp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [state, adminSession] = await Promise.all([
    readState(false),
    getAdminSession(),
  ]);
  const initialData = buildPublicDashboard(state, Boolean(adminSession));

  return (
    <HalaqahApp
      initialData={initialData}
      initialAdmin={
        adminSession
          ? {
              memberId: adminSession.memberId,
              name: adminSession.name,
              nickname: adminSession.nickname,
            }
          : null
      }
    />
  );
}
