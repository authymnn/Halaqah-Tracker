const BASE = process.env.BASE_URL || "http://127.0.0.1:3099";

async function req(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, opts);
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: res.status, headers: res.headers, json };
}

async function run() {
  console.log("1) Testing GET / (SSR HTML)...");
  const home = await fetch(`${BASE}/`);
  if (home.status !== 200) throw new Error(`Home HTTP ${home.status}`);
  const html = await home.text();
  if (!html.includes("Halaqah") || !html.includes("53")) {
    throw new Error("SSR HTML missing expected migrated session data");
  }
  console.log("   OK: SSR HTML renders cleanly with migrated data");

  console.log("2) Testing GET /api/dashboard...");
  const dash = await req("/api/dashboard");
  if (dash.status !== 200) throw new Error(`Dashboard HTTP ${dash.status}`);
  if (dash.json.allSessions.length !== 53 || dash.json.members.length !== 65) {
    throw new Error(
      `Unexpected counts: sessions=${dash.json.allSessions.length}, members=${dash.json.members.length}`
    );
  }
  console.log("   OK: 53 sessions, 65 members, latestBalance =", dash.json.latestBalance);

  console.log("3) Testing unauthorized guard on /api/admin/members...");
  const unauth = await req("/api/admin/members");
  if (unauth.status !== 401) throw new Error(`Expected 401, got ${unauth.status}`);
  console.log("   OK: Admin route properly blocks unauthenticated access");

  console.log("4) Testing Admin Login (H001)...");
  const adminPass = process.env.TEST_ADMIN_PASS;
  if (!adminPass) throw new Error("Set TEST_ADMIN_PASS to run login test");
  const login = await req("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ memberId: "H001", password: adminPass }),
  });
  if (login.status !== 200 || !login.json.success) {
    throw new Error(`Login failed: ${JSON.stringify(login.json)}`);
  }
  const cookie = (login.headers.get("set-cookie") || "").split(";")[0];
  if (!cookie.startsWith("hlq_admin_session=")) {
    throw new Error("Missing HttpOnly session cookie");
  }
  console.log("   OK: Logged in as", login.json.admin.nickname);

  console.log("5) Testing Instant Slip Upload (/api/upload + /api/files)...");
  const tinyPng = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64"
  );
  const fd = new FormData();
  fd.append("file", new Blob([tinyPng], { type: "image/png" }), "test-slip.png");
  fd.append("folder", "slips");
  const up = await req("/api/upload", { method: "POST", body: fd });
  if (up.status !== 200 || !up.json.url) {
    throw new Error(`Upload failed: ${JSON.stringify(up.json)}`);
  }
  const served = await fetch(`${BASE}${up.json.url}`);
  if (served.status !== 200 || !served.headers.get("content-type")?.includes("image/png")) {
    throw new Error(`File serving failed: HTTP ${served.status}`);
  }
  console.log("   OK: Slip uploaded & served immediately ->", up.json.url);

  console.log("6) Testing Admin Create Session -> Register -> Quick Slip -> Check-in -> Finance -> Edit -> Delete...");
  const createS = await req("/api/admin/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      sessionNo: 999,
      date: "2026-12-31",
      startTime: "20:30",
      endTime: "22:00",
      location: "Heyyyy Bangkok",
      book: "Test Book",
      sendTelegram: false,
    }),
  });
  if (createS.status !== 200) throw new Error(`Create session failed: ${JSON.stringify(createS.json)}`);

  // Register without slip first
  const reg = await req("/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId: 999, memberId: "H002", slipUrl: "", mode: "register" }),
  });
  if (reg.status !== 200 || !reg.json.success) throw new Error(`Register failed: ${JSON.stringify(reg.json)}`);

  // Instant late slip update
  const late = await req("/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId: 999, memberId: "H002", slipUrl: up.json.url, mode: "late_slip" }),
  });
  if (late.status !== 200 || !late.json.success) throw new Error(`Late slip failed: ${JSON.stringify(late.json)}`);

  // Admin toggle attendance by stable ID
  const attId = "ATT-999-H002";
  const chk = await req("/api/admin/attendance", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ id: attId, attended: true }),
  });
  if (chk.status !== 200 || !chk.json.record.attended) throw new Error(`Check-in failed: ${JSON.stringify(chk.json)}`);

  // Admin add & edit finance
  const fin = await req("/api/admin/finance", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ type: "รายจ่าย", itemName: "ขนมทดสอบ", amount: 150, sessionId: 999, slipUrl: up.json.url }),
  });
  if (fin.status !== 200 || !fin.json.record?.id) throw new Error(`Finance add failed: ${JSON.stringify(fin.json)}`);

  // Admin edit session
  const editS = await req("/api/admin/sessions", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ action: "update", id: 999, startPage: 1, endPage: 20, location: "Edited Place" }),
  });
  if (editS.status !== 200 || editS.json.session.totalPages !== 20) {
    throw new Error(`Edit session failed: ${JSON.stringify(editS.json)}`);
  }

  // Cleanup test session 999
  const delS = await req("/api/admin/sessions?id=999", {
    method: "DELETE",
    headers: { Cookie: cookie },
  });
  if (delS.status !== 200) throw new Error(`Delete test session failed: ${JSON.stringify(delS.json)}`);
  console.log("   OK: Full CRUD lifecycle passed and cleaned up!");

  console.log("ALL SMOKE TESTS PASSED!");
}

run().catch((err) => {
  console.error("SMOKE TEST FAILED:", err);
  process.exit(1);
});
