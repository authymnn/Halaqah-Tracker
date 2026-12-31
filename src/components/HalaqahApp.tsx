"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  BookMarked,
  BookOpen,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  ListChecks,
  Loader2,
  MapPin,
  Moon,
  PenLine,
  Receipt,
  RefreshCw,
  Share2,
  Shield,
  Sun,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type { PublicDashboardResponse } from "@/types/halaqah";
import { AdminWorkspace, type AdminTab } from "./AdminWorkspace";
import { ImageLightbox } from "./ImageLightbox";
import {
  QuickSlipModal,
  RegistrationModal,
  SessionDetailModal,
} from "./PublicModals";
import { StatsChart } from "./StatsChart";

interface AdminUser {
  memberId: string;
  name: string;
  nickname: string;
}

interface HalaqahAppProps {
  initialData: PublicDashboardResponse;
  initialAdmin: AdminUser | null;
}

export function HalaqahApp({ initialData, initialAdmin }: HalaqahAppProps) {
  const [data, setData] = useState<PublicDashboardResponse>(initialData);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(initialAdmin);
  const [refreshing, setRefreshing] = useState(false);

  // View state
  const [view, setView] = useState<"dashboard" | "admin">("dashboard");
  const [adminTab, setAdminTab] = useState<AdminTab>("attendance");
  const [wrapUpSignal, setWrapUpSignal] = useState(0);

  // Theme
  const [isDark, setIsDark] = useState(false);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolledPastHero(window.scrollY > 260);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    const saved = localStorage.getItem("hlq_theme");
    const prefersDark =
      saved === "dark" ||
      (!saved && window.matchMedia("(prefers-color-scheme: dark)").matches);
    setIsDark(prefersDark);
    document.documentElement.classList.toggle("dark", prefersDark);
  }, []);

  function toggleDarkMode() {
    setIsDark((prev) => {
      const next = !prev;
      localStorage.setItem("hlq_theme", next ? "dark" : "light");
      document.documentElement.classList.toggle("dark", next);
      return next;
    });
  }

  // Toast
  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const showToast = useCallback((type: "success" | "error", message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(t);
  }, [toast]);

  // Modals
  const [regOpen, setRegOpen] = useState(false);
  const [quickSlipOpen, setQuickSlipOpen] = useState(false);
  const [quickSlipMemberId, setQuickSlipMemberId] = useState<string | null>(null);
  const [detailSessionId, setDetailSessionId] = useState<number | null>(null);
  const [lightbox, setLightbox] = useState<{ url: string; title?: string } | null>(
    null
  );

  // Admin Login Modal
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [pendingAdminAction, setPendingAdminAction] = useState<
    AdminTab | "wrapup" | null
  >(null);
  const [loginMemberId, setLoginMemberId] = useState(
    initialData.admins[0]?.id || ""
  );
  const [loginPassword, setLoginPassword] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  // Refresh data from server
  const refreshDashboard = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        const { adminSession, ...dash } = json;
        setData(dash as PublicDashboardResponse);
        setAdminUser(adminSession || null);
      }
    } catch {
      showToast("error", "ไม่สามารถเชื่อมต่อเพื่ออัปเดตข้อมูลได้");
    } finally {
      setRefreshing(false);
    }
  }, [showToast]);

  function openAdminArea(target: AdminTab | "wrapup") {
    if (adminUser) {
      setView("admin");
      if (target === "wrapup") {
        setAdminTab("sessions");
        setWrapUpSignal((n) => n + 1);
      } else {
        setAdminTab(target);
      }
    } else {
      setPendingAdminAction(target);
      setLoginMemberId((prev) => prev || data.admins[0]?.id || "");
      setLoginPassword("");
      setLoginModalOpen(true);
    }
  }

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!loginMemberId || !loginPassword) return;
    setLoggingIn(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId: loginMemberId,
          password: loginPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "เข้าสู่ระบบไม่สำเร็จ");
      }
      setAdminUser(json.admin);
      setLoginModalOpen(false);
      setLoginPassword("");
      showToast("success", `ยินดีต้อนรับแอดมิน ${json.admin.nickname}`);
      setView("admin");
      if (pendingAdminAction === "wrapup") {
        setAdminTab("sessions");
        setWrapUpSignal((n) => n + 1);
      } else if (pendingAdminAction) {
        setAdminTab(pendingAdminAction);
      }
      setPendingAdminAction(null);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "รหัสผ่านไม่ถูกต้อง");
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleAdminLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAdminUser(null);
    setView("dashboard");
    showToast("success", "ออกจากระบบผู้ดูแลเรียบร้อยแล้ว");
  }

  // Reading Stats Sorting & Pagination
  const [bookSortField, setBookSortField] = useState<
    "latestId" | "pages" | "rounds" | "avg"
  >("latestId");
  const [bookSortDesc, setBookSortDesc] = useState(true);
  const [bookPage, setBookPage] = useState(1);
  const booksPerPage = 4;

  const sortedBooks = useMemo(() => {
    const arr = [...data.bookStats];
    arr.sort((a, b) => {
      const va = a[bookSortField];
      const vb = b[bookSortField];
      if (va === vb) return 0;
      return bookSortDesc ? (va < vb ? 1 : -1) : va > vb ? 1 : -1;
    });
    return arr;
  }, [data.bookStats, bookSortField, bookSortDesc]);

  const totalBookPages = Math.max(1, Math.ceil(sortedBooks.length / booksPerPage));
  const pagedBooks = sortedBooks.slice(
    (bookPage - 1) * booksPerPage,
    bookPage * booksPerPage
  );

  // Past Sessions & Member Stats Tabs
  const [bottomTab, setBottomTab] = useState<"sessions" | "members">("sessions");
  const [pastPage, setPastPage] = useState(1);
  const itemsPerPage = 10;
  const totalPastPages = Math.max(
    1,
    Math.ceil(data.pastSessions.length / itemsPerPage)
  );
  const pagedPastSessions = data.pastSessions.slice(
    (pastPage - 1) * itemsPerPage,
    pastPage * itemsPerPage
  );

  const [memberSortField, setMemberSortField] = useState<
    "totalAttended" | "name"
  >("totalAttended");
  const [memberSortDesc, setMemberSortDesc] = useState(true);
  const [memberPage, setMemberPage] = useState(1);
  const membersPerPage = 10;

  const sortedMemberStats = useMemo(() => {
    const arr = [...data.memberStats];
    arr.sort((a, b) => {
      if (memberSortField === "name") {
        return memberSortDesc
          ? b.name.localeCompare(a.name, "th")
          : a.name.localeCompare(b.name, "th");
      }
      if (a.totalAttended === b.totalAttended) return 0;
      return memberSortDesc
        ? b.totalAttended - a.totalAttended
        : a.totalAttended - b.totalAttended;
    });
    return arr;
  }, [data.memberStats, memberSortField, memberSortDesc]);

  const maxAttended = Math.max(
    1,
    ...data.memberStats.map((m) => m.totalAttended)
  );
  const totalMemberPages = Math.max(
    1,
    Math.ceil(sortedMemberStats.length / membersPerPage)
  );
  const pagedMembers = sortedMemberStats.slice(
    (memberPage - 1) * membersPerPage,
    memberPage * membersPerPage
  );

  const up = data.upcomingSession;

  async function handleCopyMessengerSummary() {
    if (!up) return;
    const fee = data.settings.defaultFeePerPerson || 30;
    const url =
      data.settings.webAppUrl || "https://authymnn.github.io/Halaqah-Tracker/";
    const lines: string[] = [
      `🕌 อัปเดตรายชื่อฮาลาเกาะห์ ครั้งที่ ${up.id}`,
      `📅 วันที่: ${up.dateDisplay}${up.dayName ? ` (${up.dayName})` : ""}`,
      `⏰ เวลา: ${up.startTime || "?"} - ${up.endTime || "?"} น.`,
      `📍 สถานที่: ${up.location}`,
      `📖 หนังสือ: ${up.book}`,
      "",
    ];
    if (data.settings.accountNum) {
      lines.push(`💳 บัญชีโอนเงิน (คนละ ${fee} บาท):`);
      lines.push(`${data.settings.bankName} (${data.settings.accountName})`);
      lines.push(`${data.settings.accountNum}`);
      lines.push("");
    }
    lines.push(`👉 ลงชื่อ/แนบสลิป: ${url}`);
    lines.push("");
    lines.push(`👥 ลงชื่อแล้วทั้งหมด ${up.attendees.length} คน`);
    if (up.attendees.length > 0) {
      [...up.attendees].reverse().forEach((a, i) => {
        lines.push(`${i + 1}. ${a.name}${a.hasSlip ? " ✅" : ""}`);
      });
    } else {
      lines.push("- ยังไม่มีผู้ลงชื่อ -");
    }
    const text = lines.join("\n");

    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
    } catch {
      // User cancelled share sheet or unsupported; fall back to copy
    }

    try {
      await navigator.clipboard.writeText(text);
      showToast("success", "คัดลอกข้อความแล้ว นำไปวางในแชทเฟสได้เลย");
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      showToast("success", "คัดลอกข้อความแล้ว นำไปวางในแชทเฟสได้เลย");
    }
  }

  return (
    <div className="min-h-screen pb-24">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed left-1/2 top-4 z-[110] w-[92%] max-w-md -translate-x-1/2">
          <div
            className={`flex items-center justify-between gap-2 rounded-2xl px-4 py-3 text-sm font-semibold text-white shadow-xl ${
              toast.type === "success" ? "bg-emerald-700" : "bg-rose-600"
            }`}
          >
            <span className="flex items-center gap-2">
              {toast.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <X className="h-4 w-4 shrink-0" />
              )}
              {toast.message}
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="opacity-80 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Sticky Header */}
      <nav className="sticky top-0 z-40 border-b border-emerald-900/10 bg-white/85 px-4 py-3 backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-950/85">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <button
            type="button"
            onClick={() => setView("dashboard")}
            className="flex items-center gap-2 text-lg font-medium tracking-tight"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-800 text-amber-300 shadow-sm">
              <BookOpen className="h-4 w-4" />
            </span>
            <span className="text-emerald-900 dark:text-emerald-300">
              Halaqah<span className="text-amber-600 dark:text-amber-400">Tracker</span>
            </span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleDarkMode}
              className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-emerald-700 dark:text-neutral-400 dark:hover:bg-neutral-800"
              title="สลับโหมดมืด/สว่าง"
            >
              {isDark ? (
                <Sun className="h-5 w-5 text-amber-400" />
              ) : (
                <Moon className="h-5 w-5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void refreshDashboard()}
              className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-emerald-700 dark:text-neutral-400 dark:hover:bg-neutral-800"
              title="รีเฟรชข้อมูลล่าสุด"
            >
              <RefreshCw
                className={`h-5 w-5 ${refreshing ? "animate-spin text-emerald-600" : ""}`}
              />
            </button>
            <button
              type="button"
              onClick={() => openAdminArea("attendance")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                adminUser
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300"
                  : "text-slate-600 hover:bg-slate-100 hover:text-emerald-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
              }`}
              title="ระบบผู้ดูแล"
            >
              <Shield className="h-4 w-4" />
              <span className="hidden sm:inline">
                {adminUser ? adminUser.nickname : "แอดมิน"}
              </span>
            </button>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="mx-auto max-w-2xl px-3.5 pt-3.5 sm:px-4 sm:pt-5">
        {view === "admin" && adminUser ? (
          <AdminWorkspace
            data={data}
            adminUser={adminUser}
            initialTab={adminTab}
            openWrapUpSignal={wrapUpSignal}
            onRefresh={refreshDashboard}
            onLogout={handleAdminLogout}
            onBackToDashboard={() => setView("dashboard")}
            onToast={showToast}
            onPreviewImage={(url, title) => setLightbox({ url, title })}
          />
        ) : (
          <div className="space-y-4 sm:space-y-6">
            {/* ============================================================
             * 1. CURRENT / UPCOMING HALAQAH HERO CARD
             * ============================================================ */}
            <section>
              <div className="mb-2.5 flex items-center justify-between">
                <h1 className="flex items-center gap-2 text-lg font-semibold text-emerald-950 dark:text-emerald-300">
                  <Calendar className="h-5 w-5 text-amber-500" />
                  ฮาลาเกาะห์ปัจจุบัน
                </h1>
                <span className="text-xs font-semibold text-slate-500 dark:text-neutral-400">
                  งบสะสมล่าสุด:{" "}
                  <b className="text-emerald-700 dark:text-emerald-400">
                    ฿{(up ? up.currentTotalFinance : data.latestBalance).toLocaleString()}
                  </b>
                </span>
              </div>

              {up ? (
                <div className="relative overflow-hidden rounded-2xl border border-emerald-200/80 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
                  {/* Status Ribbon */}
                  <div
                    className={`absolute right-0 top-0 rounded-bl-xl px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${
                      up.status === "today"
                        ? "badge-today-pulse bg-emerald-500 text-white"
                        : up.status === "pending_wrapup"
                        ? "bg-orange-500 text-white"
                        : "bg-amber-400 text-emerald-950"
                    }`}
                  >
                    {up.status === "today"
                      ? "HAPPENING NOW"
                      : up.status === "pending_wrapup"
                      ? "PENDING WRAP-UP"
                      : "UPCOMING"}
                  </div>

                  <h2 className="mt-1 text-2xl font-semibold text-emerald-950 dark:text-white">
                    ครั้งที่ {up.id}
                  </h2>
                  <p className="mb-4 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                    {up.dateDisplay} {up.dayName ? `(วัน${up.dayName})` : ""}
                  </p>

                  <div className="mb-4 space-y-2 text-sm text-slate-700 dark:text-neutral-200">
                    <div className="flex items-start gap-2.5">
                      <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <span>
                        {up.startTime || up.endTime
                          ? `${up.startTime || "?"} - ${up.endTime || "?"} น.`
                          : "ไม่ระบุเวลา"}
                      </span>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <span>{up.location}</span>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <BookMarked className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <span className="font-medium leading-snug">{up.book}</span>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <span>
                        อ่านต่อจากหน้า{" "}
                        <b className="text-emerald-700 dark:text-emerald-400">
                          {up.nextStartPage ?? "ไม่ระบุ"}
                        </b>
                      </span>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <span>
                        งบประมาณรวม{" "}
                        <b className="text-emerald-700 dark:text-emerald-400">
                          ฿{up.currentTotalFinance.toLocaleString()}
                        </b>{" "}
                        <span className="text-xs text-slate-400">
                          (ยกมา ฿{up.prevBalance.toLocaleString()} + โอนแล้ว ฿
                          {up.transferredAmount.toLocaleString()}
                          {up.roundExpense > 0
                            ? ` - จ่าย ฿${up.roundExpense.toLocaleString()}`
                            : ""}
                          )
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 pt-1">
                      <Users className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span>
                        ลงชื่อแล้ว{" "}
                        <b className="text-emerald-700 dark:text-emerald-400">
                          {up.registered}
                        </b>{" "}
                        คน (ยืนยันสลิปแล้ว{" "}
                        <b className="text-emerald-700 dark:text-emerald-400">
                          {up.confirmedCount}
                        </b>{" "}
                        คน)
                      </span>
                    </div>
                  </div>

                  {/* Book Link Button */}
                  {up.bookLink && (
                    <a
                      href={up.bookLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500 py-2.5 text-sm font-medium text-amber-600 transition hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-500/10"
                    >
                      <ExternalLink className="h-4 w-4" />
                      คลิกเพื่อเปิดไฟล์หนังสือ
                    </a>
                  )}

                  {/* Attendees Pills (tap pending attendee to open instant slip upload directly!) */}
                  {up.attendees.length > 0 && (
                    <div className="mb-4 rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-neutral-800 dark:bg-neutral-800/60">
                      <p className="mb-2 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                        รายชื่อผู้ลงชื่อ (แตะชื่อที่ยังไม่ยืนยันเพื่อแนบสลิปได้ทันที):
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {up.attendees.map((att) => (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() => {
                              if (!att.hasSlip) {
                                setQuickSlipMemberId(att.memberId);
                                setQuickSlipOpen(true);
                              } else if (adminUser && att.slipUrl) {
                                setLightbox({
                                  url: att.slipUrl,
                                  title: `สลิปของ ${att.name}`,
                                });
                              }
                            }}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                              att.hasSlip
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                                : "border-slate-200 bg-white text-slate-600 hover:border-amber-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
                            }`}
                          >
                            {att.name}
                            {att.hasSlip && (
                              <CheckCircle2 className="h-3.5 w-3.5 text-amber-500" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Primary Action Buttons */}
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setRegOpen(true)}
                      className="flex items-center justify-center gap-2 rounded-xl bg-emerald-800 py-3 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-900 active:scale-[0.98]"
                    >
                      <PenLine className="h-4 w-4" />
                      ลงชื่อเข้าร่วม
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickSlipMemberId(null);
                        setQuickSlipOpen(true);
                      }}
                      className="flex items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 py-3 text-sm font-medium text-emerald-900 transition hover:bg-emerald-100 active:scale-[0.98] dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950"
                    >
                      <Receipt className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      แนบสลิปทันที
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyMessengerSummary()}
                    className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 py-2 text-xs font-medium text-slate-600 transition hover:border-emerald-300 hover:text-emerald-800 dark:border-neutral-800 dark:bg-neutral-800/40 dark:text-neutral-300 dark:hover:border-emerald-700"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    คัดลอก / แชร์รายชื่อส่งแชทเฟส
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl border border-emerald-100 bg-white p-8 text-center shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
                  <CheckCircle2 className="mx-auto mb-3 h-12 w-12 text-emerald-500" />
                  <p className="text-base font-medium text-slate-700 dark:text-neutral-200">
                    สรุปผลฮาลาเกาะห์ครบถ้วนแล้ว
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    รอผู้ดูแลระบบเปิดฮาลาเกาะห์รอบถัดไป (ครั้งที่ {data.nextSessionNo})
                  </p>
                  {adminUser && (
                    <button
                      type="button"
                      onClick={() => openAdminArea("sessions")}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-900"
                    >
                      <CalendarPlus className="h-4 w-4" />
                      สร้างฮาลาเกาะห์รอบใหม่เลย
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Quick Admin Strip (when signed in) */}
            {adminUser && (
              <section className="grid grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => openAdminArea("attendance")}
                  className="flex flex-col items-center gap-1.5 rounded-2xl border border-emerald-200/80 bg-white p-3 text-xs font-medium text-emerald-900 shadow-sm transition hover:bg-emerald-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-emerald-300"
                >
                  <ListChecks className="h-5 w-5 text-emerald-600" />
                  เช็คชื่อ / สลิป
                </button>
                <button
                  type="button"
                  onClick={() => openAdminArea("sessions")}
                  className="flex flex-col items-center gap-1.5 rounded-2xl border border-amber-200/80 bg-white p-3 text-xs font-medium text-emerald-900 shadow-sm transition hover:bg-amber-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-amber-300"
                >
                  <CalendarPlus className="h-5 w-5 text-amber-600" />
                  จัดการ/แก้รอบ
                </button>
                <button
                  type="button"
                  onClick={() => openAdminArea("finance")}
                  className="flex flex-col items-center gap-1.5 rounded-2xl border border-emerald-200/80 bg-white p-3 text-xs font-medium text-emerald-900 shadow-sm transition hover:bg-emerald-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-emerald-300"
                >
                  <Wallet className="h-5 w-5 text-emerald-600" />
                  การเงิน / ตั้งค่า
                </button>
              </section>
            )}

            {/* ============================================================
             * 2. STATS CHART
             * ============================================================ */}
            <StatsChart pastSessions={data.pastSessions} isDark={isDark} />

            {/* ============================================================
             * 3. READING SUMMARY & BOOKS PROGRESS CARD
             * ============================================================ */}
            {data.readingTotals.totalRounds > 0 && (
              <section className="relative overflow-hidden rounded-2xl border border-amber-200/80 bg-gradient-to-br from-emerald-50/80 via-white to-amber-50/80 p-4 shadow-sm dark:border-amber-900/40 dark:from-neutral-900 dark:via-neutral-900 dark:to-neutral-900">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-emerald-950 dark:text-emerald-300">
                  <BookOpen className="h-4 w-4 text-amber-500" />
                  สรุปการอ่านหนังสือทั้งหมด
                </h2>

                <div className="mb-3 grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-emerald-100 bg-white/90 p-3 text-center shadow-xs dark:border-neutral-800 dark:bg-neutral-800/80">
                    <p className="text-[10px] font-medium uppercase text-slate-500">
                      จำนวนครั้ง
                    </p>
                    <p className="text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
                      {data.readingTotals.totalRounds}
                    </p>
                  </div>
                  <div className="rounded-xl border border-amber-100 bg-white/90 p-3 text-center shadow-xs dark:border-neutral-800 dark:bg-neutral-800/80">
                    <p className="text-[10px] font-medium uppercase text-slate-500">
                      จำนวนหน้า (รวม)
                    </p>
                    <p className="text-2xl font-semibold text-amber-600 dark:text-amber-400">
                      {data.readingTotals.totalPages.toLocaleString()}
                    </p>
                  </div>
                  <div className="col-span-2 flex items-center justify-between rounded-xl border border-amber-200/70 bg-gradient-to-r from-amber-100/80 to-yellow-100/70 px-4 py-2.5 dark:border-amber-900/40 dark:from-amber-950/40 dark:to-yellow-950/30">
                    <div>
                      <p className="text-[10px] font-medium uppercase text-amber-900/80 dark:text-amber-200/80">
                        หนังสือที่อ่านแล้ว
                      </p>
                      <p className="text-sm font-semibold text-amber-950 dark:text-amber-300">
                        {data.readingTotals.booksCount} เล่ม
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-medium uppercase text-amber-900/80 dark:text-amber-200/80">
                        เฉลี่ยต่อครั้ง
                      </p>
                      <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-400">
                        {data.readingTotals.avgPages} หน้า
                      </p>
                    </div>
                  </div>
                </div>

                {/* Book Breakdown List */}
                <div className="rounded-xl border border-emerald-100 bg-white/95 p-3 dark:border-neutral-800 dark:bg-neutral-950/60">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-neutral-800">
                    <p className="text-xs font-medium text-emerald-900 dark:text-emerald-400">
                      รายละเอียดรายเล่ม
                    </p>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={bookSortField}
                        onChange={(e) => {
                          setBookSortField(
                            e.target.value as "latestId" | "pages" | "rounds" | "avg"
                          );
                          setBookPage(1);
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                      >
                        <option value="latestId">รอบที่อ่าน (ล่าสุด)</option>
                        <option value="pages">จำนวนหน้า</option>
                        <option value="rounds">จำนวนครั้ง</option>
                        <option value="avg">หน้าเฉลี่ย</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          setBookSortDesc((v) => !v);
                          setBookPage(1);
                        }}
                        className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                      >
                        {bookSortDesc ? (
                          <ArrowDownWideNarrow className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowUpNarrowWide className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="divide-y divide-dashed divide-emerald-100 dark:divide-neutral-800">
                    {pagedBooks.map((b) => (
                      <div
                        key={b.name}
                        className="flex items-center justify-between gap-2 py-2 text-xs"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          <BookOpen className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                          <span
                            className="truncate font-semibold text-emerald-950 dark:text-neutral-100"
                            title={b.name}
                          >
                            {b.name}
                          </span>
                          {b.link && (
                            <a
                              href={b.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 rounded-md border border-amber-200 bg-amber-50 p-1 text-amber-600 hover:bg-amber-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-amber-400"
                              title="เปิดไฟล์หนังสือ"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                        <div className="shrink-0 text-right text-[10px] text-slate-500 dark:text-neutral-400">
                          <b className="text-amber-600 dark:text-amber-400">
                            {b.rounds}
                          </b>{" "}
                          ครั้ง |{" "}
                          <b className="text-emerald-700 dark:text-emerald-400">
                            {b.pages.toLocaleString()}
                          </b>{" "}
                          หน้า
                          <br />
                          เฉลี่ย <b>{b.avg}</b> หน้า/ครั้ง
                        </div>
                      </div>
                    ))}
                  </div>

                  {totalBookPages > 1 && (
                    <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 dark:border-neutral-800">
                      <button
                        type="button"
                        disabled={bookPage <= 1}
                        onClick={() => setBookPage((p) => p - 1)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 disabled:opacity-40 dark:bg-neutral-800 dark:text-neutral-300"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        ก่อนหน้า
                      </button>
                      <span className="text-[11px] font-medium text-slate-500">
                        {bookPage} / {totalBookPages}
                      </span>
                      <button
                        type="button"
                        disabled={bookPage >= totalBookPages}
                        onClick={() => setBookPage((p) => p + 1)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 disabled:opacity-40 dark:bg-neutral-800 dark:text-neutral-300"
                      >
                        ถัดไป
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* ============================================================
             * 4. PAST SESSIONS & MEMBER STATS TABS
             * ============================================================ */}
            <section>
              <div className="mb-3 flex items-center justify-between border-b border-slate-200 dark:border-neutral-800">
                <div className="flex gap-4">
                  <button
                    type="button"
                    onClick={() => setBottomTab("sessions")}
                    className={`border-b-2 pb-2 text-sm font-medium transition ${
                      bottomTab === "sessions"
                        ? "border-emerald-700 text-emerald-800 dark:border-emerald-400 dark:text-emerald-400"
                        : "border-transparent text-slate-400 hover:text-emerald-700"
                    }`}
                  >
                    รอบที่ผ่านมา ({data.pastSessions.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBottomTab("members")}
                    className={`border-b-2 pb-2 text-sm font-medium transition ${
                      bottomTab === "members"
                        ? "border-emerald-700 text-emerald-800 dark:border-emerald-400 dark:text-emerald-400"
                        : "border-transparent text-slate-400 hover:text-emerald-700"
                    }`}
                  >
                    สถิติสมาชิก ({data.memberStats.length})
                  </button>
                </div>
              </div>

              {bottomTab === "sessions" ? (
                <div className="space-y-2.5">
                  {totalPastPages > 1 && (
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={pastPage <= 1}
                        onClick={() => setPastPage((p) => p - 1)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 disabled:opacity-40 dark:border-neutral-800 dark:bg-neutral-900 dark:text-emerald-400"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <span className="self-center px-2 text-xs font-medium text-slate-500">
                        {pastPage} / {totalPastPages}
                      </span>
                      <button
                        type="button"
                        disabled={pastPage >= totalPastPages}
                        onClick={() => setPastPage((p) => p + 1)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 disabled:opacity-40 dark:border-neutral-800 dark:bg-neutral-900 dark:text-emerald-400"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  {pagedPastSessions.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setDetailSessionId(p.id)}
                      className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-emerald-700"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 text-base font-medium text-emerald-950 dark:text-emerald-300">
                          ครั้งที่ {p.id}
                          {p.isWrappedUp && (
                            <CheckCircle2 className="h-4 w-4 text-amber-500" />
                          )}
                        </p>
                        <p className="truncate text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                          {p.dateDisplay} ({p.dayName}) • {p.startTime}-{p.endTime} •{" "}
                          {p.book}
                        </p>
                        {p.startPage !== null && p.endPage !== null && (
                          <p className="mt-1 text-xs font-medium text-amber-600 dark:text-amber-400">
                            หน้า {p.startPage} - {p.endPage} (รวม {p.totalPages} หน้า)
                          </p>
                        )}
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="flex items-center justify-end gap-1 text-sm font-medium text-amber-600 dark:text-amber-400">
                          <Users className="h-3.5 w-3.5" />
                          {p.attended}/{p.registered}
                        </p>
                        <p className="mt-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          จ่าย ฿{(p.expense || 0).toLocaleString()}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <select
                        value={memberSortField}
                        onChange={(e) => {
                          setMemberSortField(
                            e.target.value as "totalAttended" | "name"
                          );
                          setMemberPage(1);
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                      >
                        <option value="totalAttended">จำนวนรอบที่เข้าร่วม</option>
                        <option value="name">ตามรายชื่อ</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          setMemberSortDesc((v) => !v);
                          setMemberPage(1);
                        }}
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                      >
                        {memberSortDesc ? (
                          <ArrowDownWideNarrow className="h-4 w-4" />
                        ) : (
                          <ArrowUpNarrowWide className="h-4 w-4" />
                        )}
                      </button>
                    </div>

                    {totalMemberPages > 1 && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={memberPage <= 1}
                          onClick={() => setMemberPage((p) => p - 1)}
                          className="rounded-lg border border-slate-200 bg-white p-1 text-emerald-700 disabled:opacity-40 dark:border-neutral-800 dark:bg-neutral-900"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <span className="px-1.5 text-xs font-medium text-slate-500">
                          {memberPage}/{totalMemberPages}
                        </span>
                        <button
                          type="button"
                          disabled={memberPage >= totalMemberPages}
                          onClick={() => setMemberPage((p) => p + 1)}
                          className="rounded-lg border border-slate-200 bg-white p-1 text-emerald-700 disabled:opacity-40 dark:border-neutral-800 dark:bg-neutral-900"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {pagedMembers.map((m, idx) => {
                    const rank = (memberPage - 1) * membersPerPage + idx + 1;
                    const showMedal =
                      memberSortField === "totalAttended" && memberSortDesc;
                    const medal =
                      showMedal && rank === 1
                        ? "🥇"
                        : showMedal && rank === 2
                        ? "🥈"
                        : showMedal && rank === 3
                        ? "🥉"
                        : null;
                    const pct = Math.round((m.totalAttended / maxAttended) * 100);

                    return (
                      <div
                        key={m.id}
                        className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white p-3 shadow-xs dark:border-neutral-800 dark:bg-neutral-900"
                      >
                        <div className="w-7 text-center text-base font-medium text-slate-400">
                          {medal || rank}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 flex items-end justify-between gap-2">
                            <span className="truncate text-xs font-medium text-emerald-950 dark:text-emerald-300">
                              {m.name}
                            </span>
                            <span className="shrink-0 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                              {m.totalAttended} ครั้ง
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-neutral-800">
                            <div
                              className="h-full rounded-full bg-emerald-600 transition-all duration-700 dark:bg-emerald-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Floating Action Buttons on Dashboard (hidden at top on mobile to never overlap hero CTAs) */}
      {view === "dashboard" && (
        <div
          className={`fixed bottom-4 right-4 z-30 flex flex-col items-end gap-2 transition-all duration-200 sm:bottom-5 sm:right-5 sm:gap-2.5 ${
            scrolledPastHero
              ? "translate-y-0 opacity-100 pointer-events-auto"
              : "translate-y-3 opacity-0 pointer-events-none sm:translate-y-0 sm:opacity-100 sm:pointer-events-auto"
          }`}
        >
          {up && adminUser && (
            <button
              type="button"
              onClick={() => openAdminArea("wrapup")}
              className="flex items-center gap-1.5 rounded-full border border-white/90 bg-orange-500 px-3.5 py-2 text-xs font-medium text-white shadow-lg transition hover:scale-105 hover:bg-orange-600 dark:border-neutral-900"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              สรุปผลรอบนี้
            </button>
          )}
          {up ? (
            <button
              type="button"
              onClick={() => setRegOpen(true)}
              className="flex items-center gap-1.5 rounded-full bg-amber-400 px-4 py-2.5 text-sm font-semibold text-emerald-950 shadow-lg transition hover:scale-105 hover:bg-amber-500"
            >
              <PenLine className="h-4 w-4" />
              ลงชื่อ
            </button>
          ) : (
            adminUser && (
              <button
                type="button"
                onClick={() => openAdminArea("sessions")}
                className="flex items-center gap-1.5 rounded-full bg-emerald-700 px-4 py-2.5 text-sm font-medium text-white shadow-lg transition hover:scale-105 hover:bg-emerald-800"
              >
                <CalendarPlus className="h-5 w-5" />
                สร้างฮลก.ใหม่
              </button>
            )
          )}
        </div>
      )}

      {/* Admin Login Modal */}
      {loginModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setLoginModalOpen(false)}
        >
          <form
            onSubmit={handleAdminLogin}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-lg font-semibold text-emerald-950 dark:text-emerald-300">
                <Shield className="h-5 w-5 text-emerald-600" />
                เข้าสู่ระบบผู้ดูแล
              </h3>
              <button
                type="button"
                onClick={() => setLoginModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-rose-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                เลือกผู้ดูแลระบบ
              </label>
              <select
                required
                value={loginMemberId}
                onChange={(e) => setLoginMemberId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              >
                <option value="" disabled>
                  เลือกแอดมิน
                </option>
                {data.admins.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nickname} ({a.name})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                รหัสผ่าน
              </label>
              <input
                type="password"
                required
                autoFocus
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="กรอกรหัสผ่าน..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={loggingIn}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 py-3 text-sm font-medium text-white shadow-sm hover:bg-emerald-900 disabled:opacity-60"
            >
              {loggingIn && <Loader2 className="h-4 w-4 animate-spin" />}
              เข้าสู่ระบบ
            </button>
          </form>
        </div>
      )}

      {/* Public Modals */}
      <RegistrationModal
        open={regOpen}
        data={data}
        onClose={() => setRegOpen(false)}
        onSuccess={(msg) => {
          showToast("success", msg);
          void refreshDashboard();
        }}
        onError={(msg) => showToast("error", msg)}
        onPreviewImage={(url, title) => setLightbox({ url, title })}
      />

      <QuickSlipModal
        open={quickSlipOpen}
        data={data}
        initialMemberId={quickSlipMemberId}
        onClose={() => setQuickSlipOpen(false)}
        onSuccess={(msg) => {
          showToast("success", msg);
          void refreshDashboard();
        }}
        onError={(msg) => showToast("error", msg)}
        onPreviewImage={(url, title) => setLightbox({ url, title })}
      />

      <SessionDetailModal
        sessionId={detailSessionId}
        onClose={() => setDetailSessionId(null)}
        onPreviewImage={(url, title) => setLightbox({ url, title })}
      />

      <ImageLightbox
        url={lightbox?.url || null}
        title={lightbox?.title}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}
