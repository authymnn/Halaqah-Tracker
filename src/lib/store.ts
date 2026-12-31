import fs from "fs/promises";
import path from "path";
import { get as blobGet, put as blobPut } from "@vercel/blob";
import rawSeed from "../../data/seed-state.json";
import type {
  BookStat,
  ComputedSession,
  HalaqahState,
  MemberStat,
  PublicDashboardResponse,
  UpcomingAttendeeSummary,
  UpcomingSessionView,
} from "@/types/halaqah";

const BLOB_STATE_KEY = "db/halaqah-state.json";
const LOCAL_RUNTIME_PATH = path.join(process.cwd(), "data", "runtime-state.json");

let memCache: { state: HalaqahState; ts: number } | null = null;
const CACHE_TTL_MS = 2500;

// Serialize writes in-process to prevent overlapping state overwrites
let writeQueue: Promise<unknown> = Promise.resolve();

export function hasBlobToken(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export function getStorageMode(): "vercel-blob" | "local-file" {
  return hasBlobToken() ? "vercel-blob" : "local-file";
}

function cloneSeedState(): HalaqahState {
  return JSON.parse(JSON.stringify(rawSeed)) as HalaqahState;
}

async function streamToString(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function readState(bypassCache = false): Promise<HalaqahState> {
  if (!bypassCache && memCache && Date.now() - memCache.ts < CACHE_TTL_MS) {
    return memCache.state;
  }

  let state: HalaqahState | null = null;

  if (hasBlobToken()) {
    try {
      const res = await blobGet(BLOB_STATE_KEY, {
        access: "private",
        useCache: false,
      });
      if (res && res.statusCode === 200 && res.stream) {
        const text = await streamToString(res.stream);
        state = JSON.parse(text) as HalaqahState;
      }
    } catch (err) {
      console.error("[store] Blob read error, checking seed:", err);
    }

    if (!state) {
      state = cloneSeedState();
      try {
        await blobPut(BLOB_STATE_KEY, JSON.stringify(state), {
          access: "private",
          contentType: "application/json",
          allowOverwrite: true,
          addRandomSuffix: false,
        });
      } catch (err) {
        console.error("[store] Initial Blob seed write error:", err);
      }
    }
  } else {
    try {
      const raw = await fs.readFile(LOCAL_RUNTIME_PATH, "utf8");
      state = JSON.parse(raw) as HalaqahState;
    } catch {
      state = cloneSeedState();
      try {
        await fs.mkdir(path.dirname(LOCAL_RUNTIME_PATH), { recursive: true });
        await fs.writeFile(LOCAL_RUNTIME_PATH, JSON.stringify(state, null, 2), "utf8");
      } catch {
        // Ignore on read-only FS
      }
    }
  }

  // Defensive defaults
  if (!state.sessions) state.sessions = [];
  if (!state.members) state.members = [];
  if (!state.attendance) state.attendance = [];
  if (!state.finance) state.finance = [];
  if (!state.settings) {
    state.settings = cloneSeedState().settings;
  }

  memCache = { state, ts: Date.now() };
  return state;
}

export async function writeState(state: HalaqahState): Promise<void> {
  state.updatedAt = new Date().toISOString();
  state.sessions.sort((a, b) => b.id - a.id);
  memCache = { state, ts: Date.now() };

  if (hasBlobToken()) {
    await blobPut(BLOB_STATE_KEY, JSON.stringify(state), {
      access: "private",
      contentType: "application/json",
      allowOverwrite: true,
      addRandomSuffix: false,
    });
  } else {
    await fs.mkdir(path.dirname(LOCAL_RUNTIME_PATH), { recursive: true });
    await fs.writeFile(LOCAL_RUNTIME_PATH, JSON.stringify(state, null, 2), "utf8");
  }
}

export function mutateState<T>(
  mutator: (state: HalaqahState) => Promise<T> | T
): Promise<T> {
  const task = writeQueue.then(async () => {
    const state = await readState(true);
    const result = await mutator(state);
    await writeState(state);
    return result;
  });
  writeQueue = task.catch(() => {});
  return task;
}

// ==========================================
// Formatting & Domain Helpers (Asia/Bangkok)
// ==========================================

export function getBangkokDateParts(date: Date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

export function getBangkokTodayISO(): string {
  const p = getBangkokDateParts();
  return `${p.year}-${p.month}-${p.day}`;
}

export function getBangkokTimestamp(): string {
  const p = getBangkokDateParts();
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}:${p.second}`;
}

export function formatYYYYMMDDToDisplay(isoDate: string): string {
  if (!isoDate) return "-";
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return isoDate;
}

export function getDayNameTH(isoDate: string): string {
  const days = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return days[d.getUTCDay()] || "";
}

export function toPreviewImageUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  const trimmed = rawUrl.trim();
  if (trimmed.includes("drive.google.com/file/d/")) {
    const match = trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (match?.[1]) {
      return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w1000`;
    }
  }
  return trimmed;
}

export function roundMoney(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function getSlipGroupKey(a: {
  id: string;
  slipRef?: string;
  slipUrl?: string;
}): string {
  const ref = String(a.slipRef || "").trim().toLowerCase();
  if (ref) return `ref:${ref}`;
  const url = String(a.slipUrl || "").trim();
  if (url) return `url:${url}`;
  return `att:${a.id}`;
}

/**
 * Computes slip income for a session with shared/duplicate slip deduplication.
 * - Multiple attendees sharing the same `slipRef` or `slipUrl` are grouped together.
 * - If any member in the group has `slipAmount > 0`, that actual amount is counted ONCE.
 * - Otherwise, legacy/unread slips fall back to `group.length * defaultFee`.
 */
export function computeSessionSlipIncome(
  rows: Array<{
    id: string;
    slipUrl?: string;
    slipRef?: string;
    slipAmount?: number | null;
    nickname?: string;
  }>,
  defaultFee: number
): {
  total: number;
  sharedKeys: Set<string>;
  sharedMap: Map<string, string[]>;
} {
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const hasSlipOrAmount =
      Boolean(r.slipUrl) || (r.slipAmount !== null && r.slipAmount !== undefined && Number(r.slipAmount) > 0);
    if (!hasSlipOrAmount) continue;
    const key = getSlipGroupKey(r);
    const list = groups.get(key) || [];
    list.push(r);
    groups.set(key, list);
  }

  let total = 0;
  const sharedKeys = new Set<string>();
  const sharedMap = new Map<string, string[]>();

  for (const [key, list] of groups.entries()) {
    if (list.length > 1) {
      sharedKeys.add(key);
      sharedMap.set(
        key,
        list.map((x) => x.nickname || x.id)
      );
    }
    const explicitAmounts = list
      .map((x) => (x.slipAmount !== null && x.slipAmount !== undefined ? Number(x.slipAmount) : NaN))
      .filter((n) => !isNaN(n) && n > 0);
    if (explicitAmounts.length > 0) {
      total += Math.max(...explicitAmounts);
    } else {
      total += list.length * defaultFee;
    }
  }

  return {
    total: roundMoney(total),
    sharedKeys,
    sharedMap,
  };
}

/**
 * Recalculates cascading running balances from a given sessionId upward
 * using each session's previous wrapped-up balance + income - expense.
 */
export function recalculateBalancesFrom(state: HalaqahState, startSessionId: number): void {
  const asc = [...state.sessions].sort((a, b) => a.id - b.id);
  for (let i = 0; i < asc.length; i++) {
    const cur = asc[i];
    if (cur.id < startSessionId) continue;
    if (!cur.isWrappedUp) continue;
    const prev = i > 0 ? asc[i - 1] : null;
    const prevBal = prev ? Number(prev.balance) || 0 : 0;
    cur.balance = roundMoney(prevBal + (Number(cur.income) || 0) - (Number(cur.expense) || 0));
  }
}

export function buildPublicDashboard(
  state: HalaqahState,
  includePrivateSlips = false
): PublicDashboardResponse {
  const memberMap = new Map(state.members.map((m) => [m.id, m]));

  // Group attendance by sessionId
  const attBySession = new Map<number, typeof state.attendance>();
  for (const a of state.attendance) {
    const list = attBySession.get(a.sessionId) || [];
    list.push(a);
    attBySession.set(a.sessionId, list);
  }

  const sortedSessions = [...state.sessions].sort((a, b) => b.id - a.id);

  const computedSessions: ComputedSession[] = sortedSessions.map((s) => {
    const rows = attBySession.get(s.id) || [];
    const hasRows = rows.length > 0;
    const registered = hasRows ? rows.length : s.legacyRegistered || 0;
    const attended = hasRows
      ? rows.filter((r) => r.attended).length
      : s.legacyAttended || 0;
    const confirmedCount = rows.filter((r) => Boolean(r.slipUrl)).length;

    return {
      ...s,
      dateDisplay: formatYYYYMMDDToDisplay(s.date),
      dayName: getDayNameTH(s.date),
      registered,
      attended,
      confirmedCount,
    };
  });

  // Identify upcoming/active (oldest unwrapped session, matching Code.gs)
  const unwrapped = computedSessions.filter((s) => !s.isWrappedUp);
  const upcomingBase = unwrapped.length > 0 ? unwrapped[unwrapped.length - 1] : null;
  const pastSessions = computedSessions.filter(
    (s) => !upcomingBase || s.id !== upcomingBase.id
  );

  const todayISO = getBangkokTodayISO();
  let upcomingSession: UpcomingSessionView | null = null;

  if (upcomingBase) {
    const rows = attBySession.get(upcomingBase.id) || [];
    const fee = Number(state.settings.defaultFeePerPerson) || 30;
    const slipCalc = computeSessionSlipIncome(rows, fee);
    const transferredAmount = slipCalc.total;

    const attendees: UpcomingAttendeeSummary[] = rows.map((a) => {
      const mem = memberMap.get(a.memberId);
      const isShared = slipCalc.sharedKeys.has(getSlipGroupKey(a));
      return {
        id: a.id,
        sessionId: a.sessionId,
        memberId: a.memberId,
        name: a.nickname || mem?.nickname || mem?.name || "ไม่ระบุ",
        fullName: a.isGuest
          ? `${a.nickname} (แขก)`
          : mem
          ? `${mem.name} (${mem.nickname})`
          : a.nickname || a.memberId,
        facebook: mem?.facebook || "",
        hasSlip: Boolean(a.slipUrl),
        slipUrl: includePrivateSlips ? a.slipUrl : "",
        attended: a.attended,
        timestamp: a.timestamp,
        isGuest: Boolean(a.isGuest),
        slipAmount: includePrivateSlips ? a.slipAmount ?? null : undefined,
        isSharedSlip: isShared,
      };
    });

    const lastWrapped = pastSessions.find((s) => s.isWrappedUp) || pastSessions[0] || null;
    const prevBalance = lastWrapped ? Number(lastWrapped.balance) || 0 : 0;

    const sessionFin = state.finance.filter((f) => f.sessionId === upcomingBase.id);
    const otherIncome = roundMoney(
      sessionFin
        .filter((f) => f.type === "รายรับ" && !f.itemName.includes("เก็บเงิน"))
        .reduce((acc, f) => acc + (Number(f.amount) || 0), 0)
    );
    const roundExpense = roundMoney(
      sessionFin
        .filter((f) => f.type === "รายจ่าย")
        .reduce((acc, f) => acc + (Number(f.amount) || 0), 0)
    );

    const nextStartPage =
      upcomingBase.startPage !== null
        ? upcomingBase.startPage
        : lastWrapped &&
          lastWrapped.book === upcomingBase.book &&
          lastWrapped.endPage !== null
        ? lastWrapped.endPage + 1
        : null;

    let status: "upcoming" | "today" | "pending_wrapup" = "upcoming";
    if (upcomingBase.date === todayISO) status = "today";
    else if (upcomingBase.date && upcomingBase.date < todayISO) status = "pending_wrapup";

    upcomingSession = {
      ...upcomingBase,
      attendees,
      nextStartPage,
      prevBalance,
      transferredAmount,
      otherIncome,
      roundExpense,
      currentTotalFinance: roundMoney(prevBalance + transferredAmount + otherIncome - roundExpense),
      status,
    };
  }

  // Member attendance stats
  const statMap = new Map<string, MemberStat>();
  for (const m of state.members) {
    statMap.set(m.id, {
      id: m.id,
      name: m.nickname || m.name,
      realName: m.name,
      facebook: m.facebook,
      totalAttended: 0,
    });
  }
  for (const a of state.attendance) {
    if (a.attended) {
      const entry = statMap.get(a.memberId);
      if (entry) entry.totalAttended += 1;
    }
  }
  const memberStats = Array.from(statMap.values())
    .filter((m) => m.totalAttended > 0)
    .sort((a, b) => b.totalAttended - a.totalAttended);

  // Reading & Book stats
  let totalPages = 0;
  let totalRounds = 0;
  const bookStatsMap = new Map<string, BookStat>();
  const bookLinks: Record<string, string> = {};

  for (let i = sortedSessions.length - 1; i >= 0; i--) {
    const s = sortedSessions[i];
    if (s.book && s.book !== "-" && s.bookLink) {
      bookLinks[s.book] = s.bookLink;
    }
  }

  for (const s of pastSessions) {
    if (!s.isWrappedUp) continue;
    totalRounds += 1;
    const pages = s.totalPages ?? 0;
    totalPages += pages;
    const bName = s.book && s.book !== "-" ? s.book : "ไม่ระบุชื่อหนังสือ";
    const existing = bookStatsMap.get(bName);
    if (!existing) {
      bookStatsMap.set(bName, {
        name: bName,
        rounds: 1,
        pages,
        avg: pages,
        latestId: s.id,
        oldestId: s.id,
        link: s.bookLink || bookLinks[bName] || "",
      });
    } else {
      existing.rounds += 1;
      existing.pages += pages;
      existing.avg = Math.round(existing.pages / existing.rounds);
      if (s.id > existing.latestId) existing.latestId = s.id;
      if (s.id < existing.oldestId) existing.oldestId = s.id;
      if (!existing.link && s.bookLink) existing.link = s.bookLink;
    }
  }

  const bookStats = Array.from(bookStatsMap.values()).sort(
    (a, b) => b.latestId - a.latestId
  );

  const locations = Array.from(
    new Set(sortedSessions.map((s) => s.location).filter((l) => l && l !== "-"))
  );
  const books = Array.from(
    new Set(sortedSessions.map((s) => s.book).filter((b) => b && b !== "-"))
  );

  const latestWrapped = sortedSessions.find((s) => s.isWrappedUp);

  const rawUrl = state.settings.webAppUrl || process.env.NEXT_PUBLIC_APP_URL || "";
  return {
    settings: {
      appTitle: state.settings.appTitle || "SLF Halaqah Tracker",
      defaultFeePerPerson: Number(state.settings.defaultFeePerPerson) || 30,
      bankName: state.settings.bankName || "",
      accountName: state.settings.accountName || "",
      accountNum: state.settings.accountNum || "",
      qrUrl: state.settings.qrUrl || "",
      qrImageUrl: toPreviewImageUrl(state.settings.qrUrl || ""),
      telegramConfigured: Boolean(
        process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID
      ),
      telegramEnabled: state.settings.telegramEnabled !== false,
      webAppUrl: rawUrl,
      spreadsheetId: state.settings.spreadsheetId || "",
    },
    upcomingSession,
    pastSessions,
    allSessions: computedSessions,
    members: state.members.map(({ passwordHash: _ignored, ...rest }) => rest),
    admins: state.members
      .filter((m) => m.isAdmin)
      .map((m) => ({ id: m.id, name: m.name, nickname: m.nickname })),
    memberStats,
    bookStats,
    bookLinks,
    locations,
    books,
    nextSessionNo: sortedSessions.length > 0 ? sortedSessions[0].id + 1 : 1,
    readingTotals: {
      totalRounds,
      totalPages,
      booksCount: bookStats.length,
      avgPages: totalRounds > 0 ? Math.round(totalPages / totalRounds) : 0,
    },
    latestBalance: latestWrapped ? Number(latestWrapped.balance) || 0 : 0,
    storageMode: getStorageMode(),
    updatedAt: state.updatedAt,
  };
}
