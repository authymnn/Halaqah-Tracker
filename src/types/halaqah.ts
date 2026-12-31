export interface HalaqahSession {
  id: number;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  location: string;
  book: string;
  bookLink: string;
  startPage: number | null;
  endPage: number | null;
  totalPages: number | null;
  legacyRegistered: number;
  legacyAttended: number;
  income: number;
  expense: number;
  balance: number;
  isWrappedUp: boolean;
}

export interface Member {
  id: string; // e.g., H001
  name: string;
  nickname: string;
  facebook: string;
  isAdmin: boolean;
  passwordHash?: string;
}

export type PublicMember = Omit<Member, "passwordHash">;

export interface SlipMeta {
  parsed: boolean;
  amount: number | null;
  refCode: string;
  senderName: string;
  transferTime: string;
  reason?: string;
}

export interface AttendanceRecord {
  id: string; // ATT-{sessionId}-{memberId}
  sessionId: number;
  timestamp: string; // dd/MM/yyyy HH:mm:ss
  memberId: string;
  nickname: string;
  attended: boolean;
  slipUrl: string;
  isGuest?: boolean;
  slipAmount?: number | null;
  slipRef?: string;
  slipSender?: string;
  slipTransferTime?: string;
}

export interface FinanceRecord {
  id: string; // FIN-xxxx
  date: string; // dd/MM/yyyy HH:mm:ss
  itemName: string;
  type: "รายรับ" | "รายจ่าย";
  amount: number;
  sessionId: number;
  slipUrl: string;
}

export interface AppSettings {
  appTitle: string;
  defaultFeePerPerson: number;
  bankName: string;
  accountName: string;
  accountNum: string;
  qrUrl: string;
  telegramEnabled: boolean;
  webAppUrl: string;
  spreadsheetId: string;
  sheetSyncWebhookUrl?: string;
  sheetSyncSecret?: string;
}

export interface HalaqahState {
  version: number;
  updatedAt: string;
  settings: AppSettings;
  sessions: HalaqahSession[];
  members: Member[];
  attendance: AttendanceRecord[];
  finance: FinanceRecord[];
  tenMinSentSessionIds?: number[];
}

export interface ComputedSession extends HalaqahSession {
  dateDisplay: string; // dd/MM/yyyy
  dayName: string;
  registered: number;
  attended: number;
  confirmedCount: number;
}

export interface UpcomingAttendeeSummary {
  id: string;
  sessionId: number;
  memberId: string;
  name: string;
  fullName: string;
  facebook: string;
  hasSlip: boolean;
  slipUrl: string;
  attended: boolean;
  timestamp: string;
  isGuest?: boolean;
  slipAmount?: number | null;
  isSharedSlip?: boolean;
}

export interface UpcomingSessionView extends ComputedSession {
  attendees: UpcomingAttendeeSummary[];
  nextStartPage: number | null;
  prevBalance: number;
  transferredAmount: number;
  otherIncome: number;
  roundExpense: number;
  currentTotalFinance: number;
  status: "upcoming" | "today" | "pending_wrapup";
}

export interface MemberStat {
  id: string;
  name: string;
  realName: string;
  facebook: string;
  totalAttended: number;
}

export interface BookStat {
  name: string;
  rounds: number;
  pages: number;
  avg: number;
  latestId: number;
  oldestId: number;
  link: string;
}

export interface PublicDashboardResponse {
  settings: {
    appTitle: string;
    defaultFeePerPerson: number;
    bankName: string;
    accountName: string;
    accountNum: string;
    qrUrl: string;
    qrImageUrl: string;
    telegramConfigured: boolean;
    telegramEnabled: boolean;
    webAppUrl: string;
    spreadsheetId: string;
  };
  upcomingSession: UpcomingSessionView | null;
  pastSessions: ComputedSession[];
  allSessions: ComputedSession[];
  members: PublicMember[];
  admins: Array<{ id: string; name: string; nickname: string }>;
  memberStats: MemberStat[];
  bookStats: BookStat[];
  bookLinks: Record<string, string>;
  locations: string[];
  books: string[];
  nextSessionNo: number;
  readingTotals: {
    totalRounds: number;
    totalPages: number;
    booksCount: number;
    avgPages: number;
  };
  latestBalance: number;
  storageMode: "vercel-blob" | "local-file";
  updatedAt: string;
}

export interface AdminSessionPayload {
  memberId: string;
  name: string;
  nickname: string;
  exp: number;
}
