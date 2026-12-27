const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const INPUT_PATH =
  "C:/Users/badro/.gemini/antigravity/brain/277a7a1c-4b32-4392-ad5b-175dcf7fe29b/.system_generated/steps/13/output.txt";
const OUTPUT_PATH = path.join(process.cwd(), "data", "seed-state.json");

function stripMarkdownLink(val) {
  const s = String(val ?? "").trim();
  const m = s.match(/^\[.*?\]\((https?:\/\/[^\)]+)\)$/);
  if (m) return m[1].trim();
  return s;
}

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(plain), salt, 32).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function parseExcelSerialToBangkok(serial) {
  // Excel/Sheets serial date epoch: 1899-12-30 UTC
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  // Serial dates from Google Sheets are in spreadsheet local timezone (Asia/Bangkok)
  const yyyy = d.getUTCFullYear();
  const mm = pad(d.getUTCMonth() + 1);
  const dd = pad(d.getUTCDate());
  const hh = pad(d.getUTCHours());
  const mi = pad(d.getUTCMinutes());
  const ss = pad(d.getUTCSeconds());
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}:${ss}`;
}

function normalizeDateYYYYMMDD(val) {
  const s = String(val ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const num = Number(s);
  if (!isNaN(num) && num > 30000 && num < 60000) {
    const ms = Math.round((num - 25569) * 86400 * 1000);
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return s;
}

function normalizeTimestamp(val) {
  const s = String(val ?? "").trim();
  if (!s) return "";
  const num = Number(s);
  if (!isNaN(num) && num > 30000 && num < 60000) {
    return parseExcelSerialToBangkok(num);
  }
  return s;
}

function parseNum(val) {
  if (val === "" || val === null || val === undefined) return null;
  const n = Number(String(val).replace(/,/g, "").trim());
  return isNaN(n) ? null : Math.round(n * 100) / 100;
}

const raw = fs.readFileSync(INPUT_PATH, "utf8");
const parts = raw.split(/\r?\n--- ([^-]+) ---\r?\n/);
const sheets = {};
for (let i = 1; i < parts.length; i += 2) {
  sheets[parts[i].trim()] = JSON.parse(parts[i + 1]);
}

// 1. Bank details from Members col F-G
const memberRows = sheets.Members || [];
const rawQrLink = memberRows[1]?.[6] ? stripMarkdownLink(memberRows[1][6]) : "";
const accountNum = memberRows[2]?.[6] ? String(memberRows[2][6]).trim() : "";
const bankName = memberRows[3]?.[6] ? String(memberRows[3][6]).trim() : "";
const accountName = memberRows[4]?.[6] ? String(memberRows[4][6]).trim() : "";

// 2. Members
const members = [];
for (let i = 1; i < memberRows.length; i++) {
  const r = memberRows[i];
  const id = String(r[0] ?? "").trim();
  if (!id) continue;
  const rawPass = String(r[4] ?? "").trim();
  const isAdmin = rawPass.length > 0;
  members.push({
    id,
    name: String(r[1] ?? "").trim(),
    nickname: String(r[2] ?? "").trim(),
    facebook: String(r[3] ?? "").trim(),
    isAdmin,
  });
}

// 3. Attendance
const attRows = sheets.Attendance || [];
const attendance = [];
const seenAtt = new Set();
for (let i = 1; i < attRows.length; i++) {
  const r = attRows[i];
  const sessionId = Number(String(r[0] ?? "").trim());
  const memberId = String(r[2] ?? "").trim();
  if (!sessionId || isNaN(sessionId) || !memberId) continue;
  const key = `${sessionId}|${memberId}`;
  if (seenAtt.has(key)) continue;
  seenAtt.add(key);
  attendance.push({
    id: `ATT-${sessionId}-${memberId}`,
    sessionId,
    timestamp: normalizeTimestamp(r[1]),
    memberId,
    nickname: String(r[3] ?? "").trim(),
    attended: String(r[4] ?? "").trim() === "✔️",
    slipUrl: stripMarkdownLink(r[5]),
  });
}

// 4. Sessions
const sessionRows = sheets.Sessions || [];
const sessions = [];
for (let i = 1; i < sessionRows.length; i++) {
  const r = sessionRows[i];
  const id = Number(String(r[0] ?? "").trim());
  if (!id || isNaN(id)) continue;
  const startPage = parseNum(r[7]);
  const endPage = parseNum(r[8]);
  const totalPages =
    parseNum(r[9]) ??
    (startPage !== null && endPage !== null && endPage >= startPage
      ? endPage - startPage + 1
      : null);
  const wrappedRaw = String(r[15] ?? "").trim().toUpperCase();
  const isWrappedUp = wrappedRaw === "TRUE" || wrappedRaw === "✔️";

  sessions.push({
    id,
    date: normalizeDateYYYYMMDD(r[1]),
    startTime: String(r[2] ?? "").trim(),
    endTime: String(r[3] ?? "").trim(),
    location: String(r[4] ?? "").trim() || "-",
    book: String(r[5] ?? "").trim() || "-",
    bookLink: stripMarkdownLink(r[6]),
    startPage,
    endPage,
    totalPages,
    legacyRegistered: parseNum(r[10]) ?? 0,
    legacyAttended: parseNum(r[11]) ?? 0,
    income: parseNum(r[12]) ?? 0,
    expense: parseNum(r[13]) ?? 0,
    balance: parseNum(r[14]) ?? 0,
    isWrappedUp,
  });
}
sessions.sort((a, b) => b.id - a.id);

// 5. Finance
const finRows = sheets.Finance || [];
const finance = [];
for (let i = 1; i < finRows.length; i++) {
  const r = finRows[i];
  const itemName = String(r[1] ?? "").trim();
  const type = String(r[2] ?? "").trim();
  const amount = parseNum(r[3]);
  if (!itemName && amount === null) continue;
  const sessionId = Number(String(r[4] ?? "").trim()) || 0;
  finance.push({
    id: `FIN-${String(i).padStart(4, "0")}`,
    date: normalizeTimestamp(r[0]),
    itemName,
    type: type === "รายรับ" ? "รายรับ" : "รายจ่าย",
    amount: amount ?? 0,
    sessionId,
    slipUrl: stripMarkdownLink(r[5]),
  });
}

const state = {
  version: 2,
  updatedAt: new Date().toISOString(),
  settings: {
    appTitle: "SLF Halaqah Tracker",
    defaultFeePerPerson: 30,
    bankName,
    accountName,
    accountNum,
    qrUrl: rawQrLink,
    telegramEnabled: true,
    webAppUrl: "",
    spreadsheetId: "1-LEpPNTFl1zsJGjG-NK6lZNX7c1XyMAf211JC7tV1bU",
  },
  sessions,
  members,
  attendance,
  finance,
};

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, JSON.stringify(state, null, 2), "utf8");
console.log("Migrated seed-state.json successfully!", {
  sessions: sessions.length,
  members: members.length,
  admins: members.filter((m) => m.isAdmin).map((m) => `${m.id}:${m.name}`),
  attendance: attendance.length,
  finance: finance.length,
  bank: { bankName, accountName, accountNum, hasQr: Boolean(rawQrLink) },
});
