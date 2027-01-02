"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BellRing,
  BookOpen,
  CalendarPlus,
  CheckCheck,
  CheckCircle2,
  Coins,
  Download,
  Edit3,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  LogOut,
  Maximize2,
  Minimize2,
  Plus,
  Receipt,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type {
  ComputedSession,
  FinanceRecord,
  PublicDashboardResponse,
  PublicMember,
} from "@/types/halaqah";
import { InstantSlipUploader } from "./InstantSlipUploader";

export type AdminTab = "attendance" | "sessions" | "finance" | "members" | "settings";

interface AdminWorkspaceProps {
  data: PublicDashboardResponse;
  adminUser: { memberId: string; name: string; nickname: string };
  initialTab?: AdminTab;
  openWrapUpSignal?: number;
  onRefresh: () => Promise<void>;
  onLogout: () => Promise<void>;
  onBackToDashboard: () => void;
  onToast: (type: "success" | "error", msg: string) => void;
  onPreviewImage: (url: string, title?: string) => void;
}

interface AttendeeAdminRow {
  id: string;
  sessionId: number;
  memberId: string;
  name: string;
  realName: string;
  nickname: string;
  facebook: string;
  attended: boolean;
  timestamp: string;
  slipUrl: string;
  isGuest?: boolean;
  hasSlip?: boolean;
  slipAmount?: number | null;
  slipRef?: string;
  isSharedSlip?: boolean;
  sharedWith?: string[];
}

function getClientSlipGroupKey(a: AttendeeAdminRow): string {
  const ref = String(a.slipRef || "").trim().toLowerCase();
  if (ref) return `ref:${ref}`;
  const url = String(a.slipUrl || "").trim();
  if (url) return `url:${url}`;
  return `att:${a.id}`;
}

function computeSlipIncomeClient(
  rows: AttendeeAdminRow[],
  defaultFee: number
): {
  total: number;
  sharedKeys: Set<string>;
  sharedNames: Map<string, string[]>;
} {
  const groups = new Map<string, AttendeeAdminRow[]>();
  for (const r of rows) {
    const hasSlipOrAmount =
      Boolean(r.slipUrl) ||
      Boolean(r.hasSlip) ||
      (r.slipAmount !== null && r.slipAmount !== undefined && Number(r.slipAmount) > 0);
    if (!hasSlipOrAmount) continue;
    const key = getClientSlipGroupKey(r);
    const list = groups.get(key) || [];
    list.push(r);
    groups.set(key, list);
  }

  let total = 0;
  const sharedKeys = new Set<string>();
  const sharedNames = new Map<string, string[]>();

  for (const [key, list] of groups.entries()) {
    if (list.length > 1) {
      sharedKeys.add(key);
      sharedNames.set(
        key,
        list.map((x) => x.nickname || x.name || x.id)
      );
    }
    const explicitAmounts = list
      .map((x) =>
        x.slipAmount !== null && x.slipAmount !== undefined ? Number(x.slipAmount) : NaN
      )
      .filter((n) => !isNaN(n) && n > 0);
    if (explicitAmounts.length > 0) {
      total += Math.max(...explicitAmounts);
    } else {
      total += list.length * defaultFee;
    }
  }

  return {
    total: Math.round(total * 100) / 100,
    sharedKeys,
    sharedNames,
  };
}

interface MemberWithCount extends PublicMember {
  totalAttended: number;
}

export function AdminWorkspace({
  data,
  adminUser,
  initialTab = "attendance",
  openWrapUpSignal = 0,
  onRefresh,
  onLogout,
  onBackToDashboard,
  onToast,
  onPreviewImage,
}: AdminWorkspaceProps) {
  const [tab, setTab] = useState<AdminTab>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const defaultSessionId =
    data.upcomingSession?.id ?? data.allSessions[0]?.id ?? 0;
  const [selectedSessionId, setSelectedSessionId] = useState<number>(defaultSessionId);

  useEffect(() => {
    if (!data.allSessions.some((s) => s.id === selectedSessionId) && defaultSessionId) {
      setSelectedSessionId(defaultSessionId);
    }
  }, [data.allSessions, selectedSessionId, defaultSessionId]);

  /* ============================================================================
   * TAB 1: ATTENDANCE STATE
   * ============================================================================ */
  const [attendees, setAttendees] = useState<AttendeeAdminRow[]>([]);
  const [loadingAtt, setLoadingAtt] = useState(false);
  const [attSearch, setAttSearch] = useState("");
  const [walkInMemberId, setWalkInMemberId] = useState("");
  const [addingWalkIn, setAddingWalkIn] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [guestAmount, setGuestAmount] = useState("");
  const [addingGuest, setAddingGuest] = useState(false);
  const [uploadingRowId, setUploadingRowId] = useState<string | null>(null);
  const inlineSlipInputRef = useRef<HTMLInputElement>(null);
  const inlineTargetRowRef = useRef<AttendeeAdminRow | null>(null);

  const loadSessionAttendance = useCallback(async (sid: number) => {
    if (!sid) return;
    setLoadingAtt(true);
    try {
      const res = await fetch(`/api/sessions/${sid}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setAttendees(json.attendees || []);
      }
    } finally {
      setLoadingAtt(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSessionId) {
      void loadSessionAttendance(selectedSessionId);
    }
  }, [selectedSessionId, loadSessionAttendance]);

  async function toggleAttendance(row: AttendeeAdminRow) {
    const nextVal = !row.attended;
    // Optimistic UI update with rollback on error
    setAttendees((prev) =>
      prev.map((a) => (a.id === row.id ? { ...a, attended: nextVal } : a))
    );
    try {
      const res = await fetch("/api/admin/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, attended: nextVal }),
      });
      if (!res.ok) throw new Error("อัปเดตไม่สำเร็จ");
      void onRefresh();
    } catch (err) {
      setAttendees((prev) =>
        prev.map((a) => (a.id === row.id ? { ...a, attended: !nextVal } : a))
      );
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    }
  }

  async function handleCheckAllWithSlip() {
    try {
      const res = await fetch("/api/admin/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "check_all_with_slip",
          sessionId: selectedSessionId,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "ไม่สำเร็จ");
      onToast("success", json.message);
      await loadSessionAttendance(selectedSessionId);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    }
  }

  async function handleAddWalkIn() {
    if (!walkInMemberId || !selectedSessionId) return;
    setAddingWalkIn(true);
    try {
      const res = await fetch("/api/admin/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: selectedSessionId,
          memberId: walkInMemberId,
          attended: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "เพิ่มรายชื่อไม่สำเร็จ");
      onToast("success", json.message);
      setWalkInMemberId("");
      await loadSessionAttendance(selectedSessionId);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setAddingWalkIn(false);
    }
  }

  async function handleAddGuest(targetSessionId: number, name: string, amountStr: string, fromWrapUp = false) {
    const trimmed = name.trim();
    if (!trimmed || !targetSessionId) return;
    const rawAmt = amountStr.trim();
    const parsedAmt =
      rawAmt !== "" && !isNaN(Number(rawAmt)) && Number(rawAmt) > 0
        ? Number(rawAmt)
        : null;
    if (fromWrapUp) setWuAddingPerson(true);
    else setAddingGuest(true);
    try {
      const res = await fetch("/api/admin/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_guest",
          sessionId: targetSessionId,
          guestName: trimmed,
          slipAmount: parsedAmt,
          attended: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "เพิ่มแขกพิเศษไม่สำเร็จ");
      onToast("success", json.message);
      if (fromWrapUp) {
        setWuGuestName("");
        setWuGuestAmount("");
        const reload = await fetch(`/api/sessions/${targetSessionId}`, { cache: "no-store" });
        if (reload.ok) {
          const rj = await reload.json();
          setWuAttendees(rj.attendees || []);
        }
      } else {
        setGuestName("");
        setGuestAmount("");
        await loadSessionAttendance(targetSessionId);
      }
      void onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      if (fromWrapUp) setWuAddingPerson(false);
      else setAddingGuest(false);
    }
  }

  async function handleUpdateRowSlipAmount(
    row: AttendeeAdminRow,
    rawVal: string,
    inWrapUp = false
  ) {
    const trimmed = rawVal.trim();
    const nextAmt =
      trimmed === ""
        ? null
        : !isNaN(Number(trimmed)) && Number(trimmed) >= 0
        ? Math.round(Number(trimmed) * 100) / 100
        : undefined;
    if (nextAmt === undefined) return;
    if ((row.slipAmount ?? null) === nextAmt) return;

    const updater = (prev: AttendeeAdminRow[]) =>
      prev.map((a) => (a.id === row.id ? { ...a, slipAmount: nextAmt } : a));
    if (inWrapUp) setWuAttendees(updater);
    else setAttendees(updater);

    try {
      const res = await fetch("/api/admin/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, slipAmount: nextAmt }),
      });
      if (!res.ok) throw new Error("บันทึกยอดเงินไม่สำเร็จ");
      onToast(
        "success",
        nextAmt === null
          ? `ล้างยอดเฉพาะของ ${row.nickname} แล้ว`
          : `บันทึกยอด ฿${nextAmt.toLocaleString()} ให้ ${row.nickname} แล้ว`
      );
      void onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    }
  }

  async function handleDeleteAttendee(row: AttendeeAdminRow) {
    if (!confirm(`ยืนยันลบ "${row.name}" ออกจากรอบครั้งที่ ${row.sessionId}?`)) return;
    try {
      const res = await fetch(
        `/api/admin/attendance?id=${encodeURIComponent(row.id)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "ลบไม่สำเร็จ");
      onToast("success", json.message);
      await loadSessionAttendance(selectedSessionId);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    }
  }

  function triggerInlineSlipUpload(row: AttendeeAdminRow) {
    inlineTargetRowRef.current = row;
    inlineSlipInputRef.current?.click();
  }

  async function handleInlineSlipSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const target = inlineTargetRowRef.current;
    e.target.value = "";
    if (!file || !target) return;

    setUploadingRowId(target.id);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "slips");
      const upRes = await fetch("/api/upload", { method: "POST", body: fd });
      const upJson = await upRes.json();
      if (!upRes.ok || !upJson.url) throw new Error(upJson.error || "อัปโหลดไม่สำเร็จ");

      const patchPayload: Record<string, unknown> = {
        id: target.id,
        slipUrl: upJson.url,
      };
      if (upJson.slipMeta?.parsed) {
        if (upJson.slipMeta.amount !== null && upJson.slipMeta.amount > 0) {
          patchPayload.slipAmount = upJson.slipMeta.amount;
        }
        if (upJson.slipMeta.refCode) {
          patchPayload.slipRef = upJson.slipMeta.refCode;
        }
      }
      const patchRes = await fetch("/api/admin/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchPayload),
      });
      if (!patchRes.ok) throw new Error("บันทึกสลิปไม่สำเร็จ");

      const detectedMsg =
        upJson.slipMeta?.parsed && upJson.slipMeta.amount
          ? ` (อ่านยอดได้ ฿${upJson.slipMeta.amount})`
          : "";
      onToast("success", `แนบสลิปให้ ${target.nickname} เรียบร้อยแล้ว!${detectedMsg}`);
      await loadSessionAttendance(selectedSessionId);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setUploadingRowId(null);
    }
  }

  const filteredAttendees = useMemo(() => {
    const q = attSearch.trim().toLowerCase();
    if (!q) return attendees;
    return attendees.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.facebook.toLowerCase().includes(q) ||
        a.memberId.toLowerCase().includes(q)
    );
  }, [attendees, attSearch]);

  const feePerPersonDefault = data.settings.defaultFeePerPerson || 30;
  const attComputedSlip = useMemo(
    () => computeSlipIncomeClient(attendees, feePerPersonDefault),
    [attendees, feePerPersonDefault]
  );

  const notRegisteredMembers = useMemo(() => {
    const registeredIds = new Set(attendees.map((a) => a.memberId));
    return data.members.filter((m) => !registeredIds.has(m.id));
  }, [data.members, attendees]);

  /* ============================================================================
   * TAB 2: SESSIONS (CREATE, EDIT ANY, WRAP-UP, REOPEN, DELETE)
   * ============================================================================ */
  const latestSession = data.allSessions[0] || null;
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newNo, setNewNo] = useState(String(data.nextSessionNo));
  const [newDate, setNewDate] = useState("");
  const [newStart, setNewStart] = useState(latestSession?.startTime || "20:30");
  const [newEnd, setNewEnd] = useState(latestSession?.endTime || "22:00");
  const [newLoc, setNewLoc] = useState(latestSession?.location || "Heyyyy Bangkok");
  const [newBook, setNewBook] = useState(latestSession?.book || "");
  const [newBookLink, setNewBookLink] = useState(latestSession?.bookLink || "");
  const [newSendTg, setNewSendTg] = useState(true);
  const [creatingSession, setCreatingSession] = useState(false);

  useEffect(() => {
    setNewNo(String(data.nextSessionNo));
  }, [data.nextSessionNo]);

  function handleNewBookChange(val: string) {
    setNewBook(val);
    if (data.bookLinks[val]) {
      setNewBookLink(data.bookLinks[val]);
    }
  }

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    setCreatingSession(true);
    try {
      const res = await fetch("/api/admin/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionNo: Number(newNo),
          date: newDate,
          startTime: newStart,
          endTime: newEnd,
          location: newLoc,
          book: newBook,
          bookLink: newBookLink,
          sendTelegram: newSendTg,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "สร้างรอบใหม่ไม่สำเร็จ");
      onToast("success", json.message);
      setShowCreateForm(false);
      setNewDate("");
      await onRefresh();
      setSelectedSessionId(json.session.id);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setCreatingSession(false);
    }
  }

  // Edit Session Modal
  const [editingSession, setEditingSession] = useState<ComputedSession | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    date: "",
    startTime: "",
    endTime: "",
    location: "",
    book: "",
    bookLink: "",
    startPage: "",
    endPage: "",
    income: "",
    expense: "",
    balance: "",
    manualBalance: false,
    isWrappedUp: true,
    recalculateFollowing: true,
  });

  function openEditSession(s: ComputedSession) {
    setEditingSession(s);
    setEditForm({
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      location: s.location,
      book: s.book,
      bookLink: s.bookLink,
      startPage: s.startPage !== null ? String(s.startPage) : "",
      endPage: s.endPage !== null ? String(s.endPage) : "",
      income: String(s.income || 0),
      expense: String(s.expense || 0),
      balance: String(s.balance || 0),
      manualBalance: false,
      isWrappedUp: s.isWrappedUp,
      recalculateFollowing: true,
    });
  }

  async function handleSaveEditSession(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSession) return;
    setEditSaving(true);
    try {
      const res = await fetch("/api/admin/sessions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          id: editingSession.id,
          ...editForm,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "บันทึกการแก้ไขไม่สำเร็จ");
      onToast("success", json.message);
      setEditingSession(null);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setEditSaving(false);
    }
  }

  async function handleReopenSession(s: ComputedSession) {
    if (!confirm(`เปิดรอบครั้งที่ ${s.id} กลับมาเป็นรอบปัจจุบัน?`)) return;
    try {
      const res = await fetch("/api/admin/sessions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reopen", id: s.id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "ไม่สำเร็จ");
      onToast("success", json.message);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    }
  }

  async function handleDeleteSession(s: ComputedSession) {
    if (
      !confirm(
        `คำเตือน: ลบฮาลาเกาะห์ครั้งที่ ${s.id} พร้อมรายชื่อลงทะเบียนและรายการการเงินของรอบนี้ทั้งหมด?`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/sessions?id=${s.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "ลบไม่สำเร็จ");
      onToast("success", json.message);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    }
  }

  // Wrap-Up Modal
  const [wrapUpOpen, setWrapUpOpen] = useState(false);
  const [wrapUpSessionId, setWrapUpSessionId] = useState<number>(0);
  const [wuLoading, setWuLoading] = useState(false);
  const [wuSubmitting, setWuSubmitting] = useState(false);
  const [wuForm, setWuForm] = useState({
    date: "",
    startTime: "",
    endTime: "",
    location: "",
    book: "",
    bookLink: "",
    startPage: "",
    endPage: "",
    sendTelegram: true,
  });
  const [wuAttendees, setWuAttendees] = useState<AttendeeAdminRow[]>([]);
  const [wuExpandAtt, setWuExpandAtt] = useState(false);
  const [wuAttSearch, setWuAttSearch] = useState("");
  const [wuWalkInId, setWuWalkInId] = useState("");
  const [wuGuestName, setWuGuestName] = useState("");
  const [wuGuestAmount, setWuGuestAmount] = useState("");
  const [wuAddingPerson, setWuAddingPerson] = useState(false);
  const [wuFinModalOpen, setWuFinModalOpen] = useState(false);
  const [wuFinType, setWuFinType] = useState<"รายจ่าย" | "รายรับ">("รายจ่าย");
  const [wuFinName, setWuFinName] = useState("");
  const [wuFinAmount, setWuFinAmount] = useState("");
  const [wuFinSlipUrl, setWuFinSlipUrl] = useState("");
  const [wuFinSaving, setWuFinSaving] = useState(false);
  const [wuFinance, setWuFinance] = useState({
    prevBalance: 0,
    liveSlipIncome: 0,
    otherIncomes: [] as Array<{
      id?: string;
      itemName: string;
      amount: number;
      slipUrl?: string;
    }>,
    expenses: [] as Array<{
      id?: string;
      itemName: string;
      amount: number;
      slipUrl?: string;
    }>,
  });

  function openWuFinanceModal(type: "รายจ่าย" | "รายรับ") {
    setWuFinType(type);
    setWuFinName("");
    setWuFinAmount("");
    setWuFinSlipUrl("");
    setWuFinModalOpen(true);
  }

  async function handleWuSaveFinance(e: React.FormEvent) {
    e.preventDefault();
    if (!wrapUpSessionId || !wuFinName.trim() || !wuFinAmount.trim()) return;
    const amt = Number(wuFinAmount);
    if (isNaN(amt) || amt <= 0) {
      onToast("error", "กรุณาระบุจำนวนเงินให้ถูกต้อง");
      return;
    }
    setWuFinSaving(true);
    try {
      const res = await fetch("/api/admin/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: wuFinType,
          itemName: wuFinName.trim(),
          amount: amt,
          sessionId: wrapUpSessionId,
          slipUrl: wuFinSlipUrl,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "บันทึกรายการไม่สำเร็จ");
      const rec = json.record as {
        id: string;
        itemName: string;
        amount: number;
        type: "รายรับ" | "รายจ่าย";
        slipUrl?: string;
      };
      setWuFinance((prev) =>
        rec.type === "รายจ่าย"
          ? { ...prev, expenses: [...prev.expenses, rec] }
          : { ...prev, otherIncomes: [...prev.otherIncomes, rec] }
      );
      setWuFinModalOpen(false);
      setWuFinName("");
      setWuFinAmount("");
      setWuFinSlipUrl("");
      onToast("success", `เพิ่ม${rec.type} "${rec.itemName}" เรียบร้อยแล้ว`);
      void onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setWuFinSaving(false);
    }
  }

  async function handleWuDeleteFinance(
    type: "รายจ่าย" | "รายรับ",
    item: { id?: string; itemName: string; amount: number }
  ) {
    if (!item.id) return;
    if (!confirm(`ลบรายการ "${item.itemName}" (฿${item.amount.toLocaleString()})?`)) {
      return;
    }
    try {
      const res = await fetch(
        `/api/admin/finance?id=${encodeURIComponent(item.id)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "ลบไม่สำเร็จ");
      setWuFinance((prev) =>
        type === "รายจ่าย"
          ? { ...prev, expenses: prev.expenses.filter((x) => x.id !== item.id) }
          : {
              ...prev,
              otherIncomes: prev.otherIncomes.filter((x) => x.id !== item.id),
            }
      );
      onToast("success", json.message || "ลบรายการเรียบร้อยแล้ว");
      void onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    }
  }

  const wuComputedSlip = useMemo(
    () => computeSlipIncomeClient(wuAttendees, feePerPersonDefault),
    [wuAttendees, feePerPersonDefault]
  );

  const wuNotRegisteredMembers = useMemo(() => {
    const registeredIds = new Set(wuAttendees.map((a) => a.memberId));
    return data.members.filter((m) => !registeredIds.has(m.id));
  }, [data.members, wuAttendees]);

  async function handleWuAddWalkIn(directMemberId?: string) {
    const targetId = directMemberId || wuWalkInId;
    if (!targetId || !wrapUpSessionId) return;
    setWuAddingPerson(true);
    try {
      const res = await fetch("/api/admin/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: wrapUpSessionId,
          memberId: targetId,
          attended: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "เพิ่มรายชื่อไม่สำเร็จ");
      if (!directMemberId) setWuWalkInId("");
      onToast("success", json.message);
      const reload = await fetch(`/api/sessions/${wrapUpSessionId}`, { cache: "no-store" });
      if (reload.ok) {
        const rj = await reload.json();
        setWuAttendees(rj.attendees || []);
      }
      void onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setWuAddingPerson(false);
    }
  }

  async function handleWuDeleteAttendee(row: AttendeeAdminRow) {
    if (!confirm(`ยืนยันลบ "${row.name}" ออกจากรอบครั้งที่ ${wrapUpSessionId}?`)) return;
    try {
      const res = await fetch(
        `/api/admin/attendance?id=${encodeURIComponent(row.id)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "ลบไม่สำเร็จ");
      setWuAttendees((prev) => prev.filter((x) => x.id !== row.id));
      onToast("success", json.message);
      void onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    }
  }

  const openWrapUpForSession = useCallback(
    async (sid: number) => {
      setWrapUpSessionId(sid);
      setWrapUpOpen(true);
      setWuLoading(true);
      try {
        const res = await fetch(`/api/sessions/${sid}`, { cache: "no-store" });
        const json = await res.json();
        const s = json.session;
        const attList = (json.attendees || []) as AttendeeAdminRow[];
        const confirmed = attList.filter((a) => Boolean(a.slipUrl)).length;
        const fee = data.settings.defaultFeePerPerson || 30;
        const otherIncomes = (json.incomes || []).filter(
          (i: { itemName: string }) => !i.itemName.includes("เก็บเงิน")
        );

        // Auto-suggest start page if empty
        let defaultStart = s.startPage !== null && s.startPage !== undefined ? String(s.startPage) : "";
        if (!defaultStart && data.upcomingSession?.id === sid && data.upcomingSession.nextStartPage) {
          defaultStart = String(data.upcomingSession.nextStartPage);
        }

        setWuForm({
          date: s.date || "",
          startTime: s.startTime || "20:30",
          endTime: s.endTime || "22:00",
          location: s.location || "",
          book: s.book || "",
          bookLink: s.bookLink || "",
          startPage: defaultStart,
          endPage: s.endPage !== null && s.endPage !== undefined ? String(s.endPage) : "",
          sendTelegram: true,
        });
        setWuAttendees(attList);
        setWuFinance({
          prevBalance: Number(json.prevBalance) || 0,
          liveSlipIncome: confirmed * fee,
          otherIncomes,
          expenses: json.expenses || [],
        });
      } catch {
        onToast("error", "ไม่สามารถโหลดข้อมูลสรุปผลได้");
        setWrapUpOpen(false);
      } finally {
        setWuLoading(false);
      }
    },
    [data.settings.defaultFeePerPerson, data.upcomingSession, onToast]
  );

  useEffect(() => {
    if (openWrapUpSignal > 0 && data.upcomingSession) {
      void openWrapUpForSession(data.upcomingSession.id);
    }
  }, [openWrapUpSignal, data.upcomingSession, openWrapUpForSession]);

  const wuTotalPages = useMemo(() => {
    const s = parseInt(wuForm.startPage, 10);
    const e = parseInt(wuForm.endPage, 10);
    if (!isNaN(s) && !isNaN(e) && e >= s) return e - s + 1;
    return 0;
  }, [wuForm.startPage, wuForm.endPage]);

  const wuLiveSlipIncome = wuComputedSlip.total;
  const wuRoundIncome =
    wuLiveSlipIncome +
    wuFinance.otherIncomes.reduce((acc, i) => acc + (Number(i.amount) || 0), 0);
  const wuRoundExpense = wuFinance.expenses.reduce(
    (acc, e) => acc + (Number(e.amount) || 0),
    0
  );
  const wuNetBalance =
    Math.round((wuFinance.prevBalance + wuRoundIncome - wuRoundExpense) * 100) /
    100;

  async function handleSubmitWrapUp(e: React.FormEvent) {
    e.preventDefault();
    if (!wuForm.date || !wuForm.book || !wuForm.startPage || !wuForm.endPage) {
      onToast("error", "กรุณากรอกวันที่ หนังสือ และหน้าเริ่ม-หน้าจบให้ครบ");
      return;
    }
    setWuSubmitting(true);
    try {
      const res = await fetch("/api/admin/sessions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "wrapup",
          sessionId: wrapUpSessionId,
          ...wuForm,
          totalPages: wuTotalPages,
          totalIncome: wuRoundIncome,
          totalExpense: wuRoundExpense,
          attendees: wuAttendees.map((a) => ({ id: a.id, attended: a.attended })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "สรุปผลไม่สำเร็จ");
      onToast(
        "success",
        wuForm.sendTelegram
          ? "สรุปผลเรียบร้อย และส่งเข้า Telegram แล้ว!"
          : "สรุปผลเรียบร้อยแล้ว!"
      );
      setWrapUpOpen(false);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setWuSubmitting(false);
    }
  }

  /* ============================================================================
   * TAB 3: FINANCE FULL CRUD
   * ============================================================================ */
  const [financeFilter, setFinanceFilter] = useState<string>(
    String(defaultSessionId || "all")
  );
  const [financeRecords, setFinanceRecords] = useState<FinanceRecord[]>([]);
  const [finSessionSlipIncome, setFinSessionSlipIncome] = useState<number | null>(
    null
  );
  const [loadingFin, setLoadingFin] = useState(false);
  const [feePerPerson, setFeePerPerson] = useState(
    String(data.settings.defaultFeePerPerson || 30)
  );
  const [finType, setFinType] = useState<"รายรับ" | "รายจ่าย">("รายจ่าย");
  const [finName, setFinName] = useState("");
  const [finAmount, setFinAmount] = useState("");
  const [finSlipUrl, setFinSlipUrl] = useState("");
  const [savingFin, setSavingFin] = useState(false);
  const [editingFinance, setEditingFinance] = useState<FinanceRecord | null>(null);

  const loadFinanceRecords = useCallback(async (filter: string) => {
    setLoadingFin(true);
    try {
      const sid = Number(filter);
      const [finRes, sessRes] = await Promise.all([
        fetch(`/api/admin/finance?sessionId=${encodeURIComponent(filter)}`, {
          cache: "no-store",
        }),
        sid && !isNaN(sid)
          ? fetch(`/api/sessions/${sid}`, { cache: "no-store" })
          : Promise.resolve(null),
      ]);
      if (finRes.ok) {
        const json = await finRes.json();
        setFinanceRecords(json.records || []);
      }
      if (sessRes && sessRes.ok) {
        const sj = await sessRes.json();
        setFinSessionSlipIncome(
          typeof sj.computedSlipIncome === "number" ? sj.computedSlipIncome : null
        );
      } else {
        setFinSessionSlipIncome(null);
      }
    } finally {
      setLoadingFin(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "finance") {
      void loadFinanceRecords(financeFilter);
    }
  }, [tab, financeFilter, loadFinanceRecords]);

  const financeSessionSummary = useMemo(() => {
    const sid = Number(financeFilter);
    if (!sid || isNaN(sid)) return null;
    const s = data.allSessions.find((item) => item.id === sid);
    return s || null;
  }, [financeFilter, data.allSessions]);

  async function handleSaveConfirmedFeeIncome() {
    const sid = Number(financeFilter);
    if (!sid || !financeSessionSummary) {
      onToast("error", "กรุณาเลือกรอบฮลก.ก่อนบันทึกรายรับ");
      return;
    }
    const fee = Number(feePerPerson) || 0;
    const defaultFee = Number(data.settings.defaultFeePerPerson) || 30;
    const total =
      fee === defaultFee && finSessionSlipIncome !== null
        ? finSessionSlipIncome
        : financeSessionSummary.confirmedCount * fee;
    if (total <= 0) {
      onToast("error", "ยังไม่มีผู้แนบสลิปยืนยันในรอบนี้");
      return;
    }
    setSavingFin(true);
    try {
      const res = await fetch("/api/admin/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "รายรับ",
          itemName: `เก็บเงินผู้เข้าร่วม (${financeSessionSummary.confirmedCount} คน × ${fee} บาท)`,
          amount: total,
          sessionId: sid,
          replaceMatchingFee: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "บันทึกไม่สำเร็จ");
      onToast("success", json.message);
      await loadFinanceRecords(financeFilter);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setSavingFin(false);
    }
  }

  async function handleAddFinance(e: React.FormEvent) {
    e.preventDefault();
    const sid =
      financeFilter === "all" ? defaultSessionId : Number(financeFilter);
    setSavingFin(true);
    try {
      const res = await fetch("/api/admin/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: finType,
          itemName: finName,
          amount: Number(finAmount),
          sessionId: sid,
          slipUrl: finSlipUrl,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "บันทึกไม่สำเร็จ");
      onToast("success", json.message);
      setFinName("");
      setFinAmount("");
      setFinSlipUrl("");
      await loadFinanceRecords(financeFilter);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setSavingFin(false);
    }
  }

  async function handleUpdateFinance(e: React.FormEvent) {
    e.preventDefault();
    if (!editingFinance) return;
    setSavingFin(true);
    try {
      const res = await fetch("/api/admin/finance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingFinance),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "แก้ไขไม่สำเร็จ");
      onToast("success", json.message);
      setEditingFinance(null);
      await loadFinanceRecords(financeFilter);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setSavingFin(false);
    }
  }

  async function handleDeleteFinance(rec: FinanceRecord) {
    if (!confirm(`ลบรายการ "${rec.itemName}" (฿${rec.amount})?`)) return;
    try {
      const res = await fetch(
        `/api/admin/finance?id=${encodeURIComponent(rec.id)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "ลบไม่สำเร็จ");
      onToast("success", json.message);
      await loadFinanceRecords(financeFilter);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    }
  }

  /* ============================================================================
   * TAB 4: MEMBERS FULL CRUD
   * ============================================================================ */
  const [membersList, setMembersList] = useState<MemberWithCount[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [editingMember, setEditingMember] = useState<{
    id: string;
    name: string;
    nickname: string;
    facebook: string;
    isAdmin: boolean;
    newPassword: string;
  } | null>(null);
  const [addingMember, setAddingMember] = useState(false);
  const [newMemForm, setNewMemForm] = useState({
    name: "",
    nickname: "",
    facebook: "",
    isAdmin: false,
    password: "",
  });

  const loadAdminMembers = useCallback(async () => {
    setLoadingMembers(true);
    try {
      const res = await fetch("/api/admin/members", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setMembersList(json.members || []);
      }
    } finally {
      setLoadingMembers(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "members") {
      void loadAdminMembers();
    }
  }, [tab, loadAdminMembers]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return membersList;
    return membersList.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.nickname.toLowerCase().includes(q) ||
        m.facebook.toLowerCase().includes(q)
    );
  }, [membersList, memberSearch]);

  async function handleAdminAddMember(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/admin/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newMemForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "เพิ่มสมาชิกไม่สำเร็จ");
      onToast("success", json.message);
      setAddingMember(false);
      setNewMemForm({
        name: "",
        nickname: "",
        facebook: "",
        isAdmin: false,
        password: "",
      });
      await loadAdminMembers();
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    }
  }

  async function handleSaveEditMember(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMember) return;
    try {
      const res = await fetch("/api/admin/members", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingMember),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "แก้ไขไม่สำเร็จ");
      onToast("success", json.message);
      setEditingMember(null);
      await loadAdminMembers();
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    }
  }

  async function handleDeleteMember(m: MemberWithCount) {
    if (!confirm(`ยืนยันลบสมาชิก "${m.nickname || m.name}" (${m.id})?`)) return;
    try {
      const res = await fetch(
        `/api/admin/members?id=${encodeURIComponent(m.id)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "ลบไม่สำเร็จ");
      onToast("success", json.message);
      await loadAdminMembers();
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    }
  }

  /* ============================================================================
   * TAB 5: SETTINGS & BACKUP
   * ============================================================================ */
  const [settingsForm, setSettingsForm] = useState({
    appTitle: data.settings.appTitle,
    defaultFeePerPerson: String(data.settings.defaultFeePerPerson),
    bankName: data.settings.bankName,
    accountName: data.settings.accountName,
    accountNum: data.settings.accountNum,
    qrUrl: data.settings.qrUrl,
    telegramEnabled: data.settings.telegramEnabled,
    webAppUrl: data.settings.webAppUrl,
    sheetSyncWebhookUrl: "",
    sheetSyncSecret: "",
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingTg, setTestingTg] = useState(false);

  useEffect(() => {
    if (tab === "settings") {
      fetch("/api/admin/settings", { cache: "no-store" })
        .then((r) => r.json())
        .then((json) => {
          if (json.settings) {
            setSettingsForm({
              appTitle: json.settings.appTitle || "SLF Halaqah Tracker",
              defaultFeePerPerson: String(json.settings.defaultFeePerPerson ?? 30),
              bankName: json.settings.bankName || "",
              accountName: json.settings.accountName || "",
              accountNum: json.settings.accountNum || "",
              qrUrl: json.settings.qrUrl || "",
              telegramEnabled: json.settings.telegramEnabled !== false,
              webAppUrl: json.settings.webAppUrl || "",
              sheetSyncWebhookUrl: json.settings.sheetSyncWebhookUrl || "",
              sheetSyncSecret: json.settings.sheetSyncSecret || "",
            });
          }
        })
        .catch(() => {});
    }
  }, [tab]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...settingsForm,
          defaultFeePerPerson: Number(settingsForm.defaultFeePerPerson) || 30,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "บันทึกไม่สำเร็จ");
      onToast("success", json.message);
      await onRefresh();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSettingsAction(action: "test_telegram" | "run_daily_reminder" | "export_backup") {
    setTestingTg(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "ไม่สำเร็จ");
      if (action === "export_backup" && json.backup) {
        const blob = new Blob([JSON.stringify(json.backup, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `halaqah-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        onToast("success", "ดาวน์โหลดไฟล์สำรองข้อมูล JSON เรียบร้อยแล้ว");
      } else {
        onToast("success", json.message);
      }
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setTestingTg(false);
    }
  }

  function handleExportSessionsCsv() {
    const header = [
      "ครั้งที่",
      "วันที่",
      "เวลาเริ่ม",
      "เวลาจบ",
      "สถานที่",
      "หนังสือ",
      "หน้าเริ่ม",
      "หน้าจบ",
      "จำนวนหน้า",
      "ลงชื่อ",
      "มาจริง",
      "รายรับ",
      "รายจ่าย",
      "คงเหลือ",
      "สรุปผลแล้ว",
    ];
    const rows = data.allSessions.map((s) => [
      s.id,
      s.date,
      s.startTime,
      s.endTime,
      `"${(s.location || "").replace(/"/g, '""')}"`,
      `"${(s.book || "").replace(/"/g, '""')}"`,
      s.startPage ?? "",
      s.endPage ?? "",
      s.totalPages ?? "",
      s.registered,
      s.attended,
      s.income,
      s.expense,
      s.balance,
      s.isWrappedUp ? "TRUE" : "FALSE",
    ]);
    const csv = "\uFEFF" + [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `halaqah-sessions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onToast("success", "ส่งออก CSV สรุปรอบฮลก.เรียบร้อยแล้ว");
  }

  return (
    <div className="space-y-4">
      {/* Hidden inline file picker for 1-tap slip attachment per attendee row */}
      <input
        ref={inlineSlipInputRef}
        type="file"
        accept="image/*"
        onChange={handleInlineSlipSelected}
        className="hidden"
      />

      {/* Admin Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <div>
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-emerald-600" />
            <h2 className="text-lg font-semibold text-emerald-950 dark:text-emerald-300">
              ระบบจัดการแอดมิน
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-neutral-400">
            ผู้ดูแล:{" "}
            <span className="font-medium text-amber-600 dark:text-amber-400">
              {adminUser.nickname} ({adminUser.memberId})
            </span>{" "}
            • โหมดจัดเก็บ:{" "}
            <span className="font-mono text-[11px]">{data.storageMode}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
          >
            กลับหน้าหลัก
          </button>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
          >
            <LogOut className="h-3.5 w-3.5" />
            ออก
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: "attendance", label: "เช็คชื่อ", icon: CheckCheck },
            { id: "sessions", label: "รอบฮลก.", icon: BookOpen },
            { id: "finance", label: "การเงิน", icon: Coins },
            { id: "members", label: "สมาชิก", icon: Users },
            { id: "settings", label: "ตั้งค่า", icon: Settings },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
              tab === id
                ? "bg-emerald-800 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-600 hover:border-emerald-300 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* ====================================================================
       * TAB 1: ATTENDANCE & WALK-IN + INLINE SLIP ATTACH
       * ==================================================================== */}
      {tab === "attendance" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
            <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <select
                value={selectedSessionId}
                onChange={(e) => setSelectedSessionId(Number(e.target.value))}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              >
                {data.allSessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    ครั้งที่ {s.id} ({s.dateDisplay}){" "}
                    {s.isWrappedUp ? "✓ สรุปแล้ว" : "• กำลังเปิด"}
                  </option>
                ))}
              </select>

              {data.allSessions.find((s) => s.id === selectedSessionId) &&
                !data.allSessions.find((s) => s.id === selectedSessionId)?.isWrappedUp && (
                  <button
                    type="button"
                    onClick={() => void openWrapUpForSession(selectedSessionId)}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-medium text-emerald-950 shadow-sm hover:bg-amber-600"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    สรุปผลรอบนี้
                  </button>
                )}
            </div>

            {/* Stats Strip */}
            <div className="mb-3 grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl bg-slate-50 p-2 dark:bg-neutral-800/70">
                <p className="text-[10px] font-semibold text-slate-500">ลงชื่อ</p>
                <p className="text-base font-semibold text-slate-800 dark:text-white">
                  {attendees.length}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 p-2 dark:bg-amber-950/30">
                <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                  สลิป
                </p>
                <p className="text-base font-semibold text-amber-700 dark:text-amber-400">
                  {attendees.filter((a) => a.slipUrl).length}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-2 dark:bg-emerald-950/30">
                <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                  มาจริง
                </p>
                <p className="text-base font-semibold text-emerald-700 dark:text-emerald-400">
                  {attendees.filter((a) => a.attended).length}
                </p>
              </div>
              <div className="rounded-xl bg-sky-50 p-2 dark:bg-sky-950/30">
                <p className="text-[10px] font-semibold text-sky-700 dark:text-sky-400">
                  ยอดโอน
                </p>
                <p className="text-base font-semibold text-sky-700 dark:text-sky-400">
                  ฿{attComputedSlip.total.toLocaleString()}
                </p>
              </div>
            </div>

            {/* Quick Walk-in Add + Check All */}
            <div className="mb-2 flex flex-col gap-2 sm:flex-row">
              <div className="flex flex-1 gap-1.5">
                <select
                  value={walkInMemberId}
                  onChange={(e) => setWalkInMemberId(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                >
                  <option value="">+ เพิ่มสมาชิกมาหน้างาน (Walk-in)...</option>
                  {notRegisteredMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nickname || m.name} ({m.name}) [{m.id}]
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!walkInMemberId || addingWalkIn}
                  onClick={() => void handleAddWalkIn()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {addingWalkIn ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  เพิ่ม
                </button>
              </div>
              <button
                type="button"
                onClick={() => void handleCheckAllWithSlip()}
                className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                เช็คชื่อคนที่มีสลิปทั้งหมด
              </button>
            </div>

            {/* Quick Guest / Non-Member Add (ไม่เพิ่มลงทะเบียนสมาชิก) */}
            <div className="mb-3 flex flex-wrap gap-1.5 rounded-xl border border-dashed border-amber-300 bg-amber-50/40 p-2 dark:border-amber-800/70 dark:bg-amber-950/20">
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && guestName.trim()) {
                    e.preventDefault();
                    void handleAddGuest(selectedSessionId, guestName, guestAmount, false);
                  }
                }}
                placeholder="+ เพิ่มคนนอก / แขกพิเศษ (ไม่ลงทะเบียนสมาชิก)..."
                className="min-w-[160px] flex-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-amber-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
              />
              <input
                type="number"
                step="0.01"
                min="0"
                value={guestAmount}
                onChange={(e) => setGuestAmount(e.target.value)}
                placeholder="฿ ยอด (ถ้ามี)"
                className="w-24 rounded-lg border border-amber-200 bg-white px-2 py-1.5 text-right text-xs outline-none focus:border-amber-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
              />
              <button
                type="button"
                disabled={!guestName.trim() || addingGuest}
                onClick={() =>
                  void handleAddGuest(selectedSessionId, guestName, guestAmount, false)
                }
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-medium text-emerald-950 hover:bg-amber-600 disabled:opacity-50"
              >
                {addingGuest ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <UserPlus className="h-3.5 w-3.5" />
                )}
                เพิ่มแขก
              </button>
            </div>

            {/* Search */}
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={attSearch}
                onChange={(e) => setAttSearch(e.target.value)}
                placeholder="ค้นหาชื่อผู้ลงชื่อในรอบนี้..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-emerald-500 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
            </div>

            {/* Attendees List */}
            {loadingAtt ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
              </div>
            ) : filteredAttendees.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                ไม่มีรายชื่อผู้ลงทะเบียนในรอบนี้
              </p>
            ) : (
              <div className="max-h-[480px] space-y-2 overflow-y-auto pr-1">
                {filteredAttendees.map((row) => {
                  const gKey = getClientSlipGroupKey(row);
                  const isShared = attComputedSlip.sharedKeys.has(gKey);
                  const sharedPeerNames = (attComputedSlip.sharedNames.get(gKey) || []).filter(
                    (n) => n !== (row.nickname || row.name || row.id)
                  );
                  return (
                  <div
                    key={row.id}
                    className={`flex flex-wrap items-center gap-2 rounded-xl border p-2.5 transition ${
                      row.attended
                        ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/60 dark:bg-emerald-950/20"
                        : "border-slate-200 bg-slate-50/60 dark:border-neutral-800 dark:bg-neutral-800/40"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={row.attended}
                      onChange={() => void toggleAttendance(row)}
                      className="h-5 w-5 shrink-0 cursor-pointer rounded accent-emerald-700"
                    />
                    <div
                      className="min-w-[120px] flex-1 cursor-pointer"
                      onClick={() => void toggleAttendance(row)}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-xs font-medium text-slate-800 dark:text-neutral-100">
                          {row.name}
                        </p>
                        {row.isGuest && (
                          <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                            แขก
                          </span>
                        )}
                        {isShared && (
                          <span
                            title={
                              sharedPeerNames.length
                                ? `ใช้สลิปร่วมกับ: ${sharedPeerNames.join(", ")}`
                                : "ใช้สลิปร่วมกัน"
                            }
                            className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-800 dark:bg-sky-900/50 dark:text-sky-300"
                          >
                            สลิปร่วม
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[10px] text-slate-500 dark:text-neutral-400">
                        {row.memberId} • {row.facebook} • {row.timestamp}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <input
                        key={`${row.id}-${row.slipAmount ?? "none"}`}
                        type="number"
                        step="0.01"
                        min="0"
                        defaultValue={
                          row.slipAmount !== null && row.slipAmount !== undefined
                            ? String(row.slipAmount)
                            : ""
                        }
                        onBlur={(e) =>
                          void handleUpdateRowSlipAmount(row, e.target.value, false)
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                        placeholder={`฿${row.slipUrl ? feePerPersonDefault : "-"}`}
                        title="ยอดโอนจริงในสลิป (ปล่อยว่าง=คิดตามค่าธรรมเนียมปกติ)"
                        className="w-16 rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-right text-[11px] font-medium text-slate-700 outline-none focus:border-emerald-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
                      />

                      {row.slipUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewImage(row.slipUrl, `สลิปของ ${row.name}`)
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-900/50 dark:text-emerald-300"
                          title="ดูสลิป"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          ดูสลิป
                        </button>
                      ) : null}

                      <button
                        type="button"
                        disabled={uploadingRowId === row.id}
                        onClick={() => triggerInlineSlipUpload(row)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                        title={row.slipUrl ? "เปลี่ยนสลิป" : "แนบสลิปทันที"}
                      >
                        {uploadingRowId === row.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        {row.slipUrl ? "เปลี่ยน" : "แนบสลิป"}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteAttendee(row)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        title="ลบออกจากรอบนี้"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
       * TAB 2: SESSIONS MANAGEMENT (CREATE + EDIT ANY + WRAP-UP + DELETE)
       * ==================================================================== */}
      {tab === "sessions" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-700 dark:text-neutral-200">
              จัดการรอบฮาลาเกาะห์ทั้งหมด ({data.allSessions.length} รอบ)
            </h3>
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-emerald-900"
            >
              <CalendarPlus className="h-4 w-4" />
              {showCreateForm ? "ซ่อนฟอร์ม" : "สร้างรอบใหม่"}
            </button>
          </div>

          {showCreateForm && (
            <form
              onSubmit={handleCreateSession}
              className="space-y-3 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm dark:border-emerald-900/60 dark:bg-neutral-900"
            >
              <h4 className="text-sm font-semibold text-emerald-900 dark:text-emerald-300">
                สร้างฮาลาเกาะห์รอบใหม่
              </h4>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                    ครั้งที่
                  </label>
                  <input
                    type="number"
                    required
                    value={newNo}
                    onChange={(e) => setNewNo(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                    วันที่จัดกิจกรรม *
                  </label>
                  <input
                    type="date"
                    required
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                    เวลาเริ่ม
                  </label>
                  <input
                    type="time"
                    required
                    value={newStart}
                    onChange={(e) => setNewStart(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                    เวลาจบ
                  </label>
                  <input
                    type="time"
                    required
                    value={newEnd}
                    onChange={(e) => setNewEnd(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                  สถานที่ *
                </label>
                <input
                  type="text"
                  list="hlq-locations"
                  required
                  value={newLoc}
                  onChange={(e) => setNewLoc(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                  หนังสือ * (พิมพ์หรือเลือกจากเดิม ระบบดึงลิงก์ให้อัตโนมัติ)
                </label>
                <input
                  type="text"
                  list="hlq-books"
                  required
                  value={newBook}
                  onChange={(e) => handleNewBookChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                  ลิงก์ไฟล์หนังสือ (ถ้ามี)
                </label>
                <input
                  type="url"
                  value={newBookLink}
                  onChange={(e) => setNewBookLink(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={newSendTg}
                  onChange={(e) => setNewSendTg(e.target.checked)}
                  className="h-4 w-4 accent-emerald-700"
                />
                ส่งประกาศเปิดลงชื่อเข้ากลุ่ม Telegram ทันที
              </label>
              <button
                type="submit"
                disabled={creatingSession}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 py-2.5 text-sm font-medium text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                {creatingSession && <Loader2 className="h-4 w-4 animate-spin" />}
                สร้างฮาลาเกาะห์ครั้งที่ {newNo}
              </button>
            </form>
          )}

          {/* Sessions List */}
          <div className="space-y-2">
            {data.allSessions.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-medium text-emerald-950 dark:text-emerald-300">
                        ครั้งที่ {s.id}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          s.isWrappedUp
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300"
                            : "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300"
                        }`}
                      >
                        {s.isWrappedUp ? "สรุปผลแล้ว" : "เปิดรับลงชื่อ"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-neutral-400">
                      {s.dateDisplay} ({s.dayName}) • {s.startTime}-{s.endTime} •{" "}
                      {s.location}
                    </p>
                    <p className="mt-1 line-clamp-1 text-xs font-medium text-slate-700 dark:text-neutral-200">
                      {s.book}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      หน้า {s.startPage ?? "-"}-{s.endPage ?? "-"} ({s.totalPages ?? 0}{" "}
                      หน้า) • มา {s.attended}/{s.registered} คน • รับ ฿
                      {s.income.toLocaleString()} / จ่าย ฿{s.expense.toLocaleString()} /
                      คงเหลือ <b>฿{s.balance.toLocaleString()}</b>
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {!s.isWrappedUp ? (
                      <button
                        type="button"
                        onClick={() => void openWrapUpForSession(s.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-medium text-emerald-950 hover:bg-amber-600"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        สรุปผล
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleReopenSession(s)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-neutral-700 dark:text-neutral-300"
                        title="เปิดกลับมาเป็นรอบปัจจุบัน"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        เปิดใหม่
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditSession(s)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      แก้ไข
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSession(s)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      title="ลบรอบนี้"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ====================================================================
       * TAB 3: FINANCE FULL CRUD
       * ==================================================================== */}
      {tab === "finance" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-neutral-400">
              กรองตามรอบฮาลาเกาะห์
            </label>
            <select
              value={financeFilter}
              onChange={(e) => setFinanceFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
            >
              <option value="all">แสดงรายการการเงินทั้งหมด</option>
              {data.allSessions.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  ครั้งที่ {s.id} ({s.dateDisplay}) — คงเหลือ ฿{s.balance.toLocaleString()}
                </option>
              ))}
            </select>

            {financeSessionSummary && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                <p className="text-xs font-medium text-emerald-900 dark:text-emerald-300">
                  คำนวณรายรับจากผู้แนบสลิป (ครั้งที่ {financeSessionSummary.id})
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                  <span>
                    ยืนยันสลิป:{" "}
                    <b className="text-base text-amber-600 dark:text-amber-400">
                      {financeSessionSummary.confirmedCount}
                    </b>{" "}
                    คน
                  </span>
                  <span className="flex items-center gap-1">
                    คนละ
                    <input
                      type="number"
                      value={feePerPerson}
                      onChange={(e) => setFeePerPerson(e.target.value)}
                      className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-medium dark:border-neutral-700 dark:bg-neutral-800"
                    />
                    บาท
                  </span>
                  <span>
                    รวม{" "}
                    <b className="text-base text-emerald-700 dark:text-emerald-400">
                      ฿
                      {(
                        (Number(feePerPerson) || 0) ===
                          (Number(data.settings.defaultFeePerPerson) || 30) &&
                        finSessionSlipIncome !== null
                          ? finSessionSlipIncome
                          : financeSessionSummary.confirmedCount *
                            (Number(feePerPerson) || 0)
                      ).toLocaleString()}
                    </b>
                  </span>
                </div>
                <button
                  type="button"
                  disabled={savingFin}
                  onClick={() => void handleSaveConfirmedFeeIncome()}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 py-2 text-xs font-medium text-white hover:bg-emerald-900 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  บันทึก/อัปเดตรายรับจากสลิปรอบนี้
                </button>
              </div>
            )}
          </div>

          {/* Add New Finance Record */}
          <form
            onSubmit={handleAddFinance}
            className="space-y-3 rounded-2xl border border-amber-200/80 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900"
          >
            <h4 className="text-sm font-semibold text-emerald-950 dark:text-emerald-300">
              บันทึกรายรับอื่น / รายจ่าย
            </h4>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFinType("รายจ่าย")}
                className={`rounded-xl py-2 text-xs font-medium transition ${
                  finType === "รายจ่าย"
                    ? "bg-rose-600 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                }`}
              >
                รายจ่าย
              </button>
              <button
                type="button"
                onClick={() => setFinType("รายรับ")}
                className={`rounded-xl py-2 text-xs font-medium transition ${
                  finType === "รายรับ"
                    ? "bg-emerald-700 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                }`}
              >
                รายรับ
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                required
                value={finName}
                onChange={(e) => setFinName(e.target.value)}
                placeholder="ชื่อรายการ (เช่น ขนม, ชา, บริจาค)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600 sm:col-span-2 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
              <input
                type="number"
                step="0.01"
                required
                value={finAmount}
                onChange={(e) => setFinAmount(e.target.value)}
                placeholder="จำนวนเงิน (บาท)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
            </div>

            <InstantSlipUploader
              folder="finance"
              compact
              value={finSlipUrl}
              onChange={setFinSlipUrl}
              onPreview={(u) => onPreviewImage(u, "ใบเสร็จ/สลิป")}
              label="แนบใบเสร็จ / สลิป (ถ้ามี — อัปโหลดทันที)"
            />

            <button
              type="submit"
              disabled={savingFin}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-sm font-medium text-emerald-950 shadow-sm hover:bg-amber-600 disabled:opacity-60"
            >
              {savingFin && <Loader2 className="h-4 w-4 animate-spin" />}
              บันทึกรายการ
            </button>
          </form>

          {/* Finance Ledger List */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
            <h4 className="mb-3 text-sm font-semibold text-slate-800 dark:text-neutral-200">
              รายการการเงิน ({financeRecords.length} รายการ)
            </h4>
            {loadingFin ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
              </div>
            ) : financeRecords.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                ยังไม่มีรายการการเงินในตัวกรองนี้
              </p>
            ) : (
              <div className="space-y-2">
                {financeRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-neutral-800 dark:bg-neutral-800/50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            rec.type === "รายรับ"
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300"
                              : "bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300"
                          }`}
                        >
                          {rec.type}
                        </span>
                        <span className="truncate text-xs font-medium text-slate-800 dark:text-neutral-100">
                          {rec.itemName}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        ครั้งที่ {rec.sessionId || "-"} • {rec.date}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`text-sm font-semibold ${
                          rec.type === "รายรับ"
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {rec.type === "รายรับ" ? "+" : "-"}฿
                        {rec.amount.toLocaleString()}
                      </span>
                      {rec.slipUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewImage(rec.slipUrl, `สลิป: ${rec.itemName}`)
                          }
                          className="rounded-lg bg-emerald-100 p-1.5 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-900/50 dark:text-emerald-300"
                          title="ดูสลิป"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingFinance({ ...rec })}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-neutral-700"
                        title="แก้ไข"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteFinance(rec)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        title="ลบ"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
       * TAB 4: MEMBERS FULL CRUD
       * ==================================================================== */}
      {tab === "members" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="ค้นหาสมาชิก (รหัส, ชื่อ, ชื่อเล่น, Facebook)..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-emerald-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => setAddingMember((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-900"
            >
              <UserPlus className="h-4 w-4" />
              เพิ่มสมาชิก
            </button>
          </div>

          {addingMember && (
            <form
              onSubmit={handleAdminAddMember}
              className="space-y-2.5 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900"
            >
              <h4 className="text-sm font-semibold text-emerald-900 dark:text-emerald-300">
                เพิ่มสมาชิกใหม่
              </h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  value={newMemForm.name}
                  onChange={(e) =>
                    setNewMemForm((f) => ({ ...f, name: e.target.value }))
                  }
                  placeholder="ชื่อจริง *"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
                <input
                  type="text"
                  required
                  value={newMemForm.nickname}
                  onChange={(e) =>
                    setNewMemForm((f) => ({ ...f, nickname: e.target.value }))
                  }
                  placeholder="ชื่อเล่น *"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
                <input
                  type="text"
                  value={newMemForm.facebook}
                  onChange={(e) =>
                    setNewMemForm((f) => ({ ...f, facebook: e.target.value }))
                  }
                  placeholder="Facebook"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={newMemForm.isAdmin}
                    onChange={(e) =>
                      setNewMemForm((f) => ({ ...f, isAdmin: e.target.checked }))
                    }
                    className="accent-emerald-700"
                  />
                  ตั้งเป็นแอดมิน
                </label>
                {newMemForm.isAdmin && (
                  <input
                    type="password"
                    required
                    value={newMemForm.password}
                    onChange={(e) =>
                      setNewMemForm((f) => ({ ...f, password: e.target.value }))
                    }
                    placeholder="รหัสผ่านแอดมิน (อย่างน้อย 4 ตัว)"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-800"
                  />
                )}
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-800 py-2 text-xs font-medium text-white hover:bg-emerald-900"
              >
                บันทึกสมาชิกใหม่
              </button>
            </form>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
            <h4 className="mb-3 text-sm font-semibold text-slate-700 dark:text-neutral-200">
              รายชื่อสมาชิกทั้งหมด ({filteredMembers.length} คน)
            </h4>
            {loadingMembers ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
              </div>
            ) : (
              <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
                {filteredMembers.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-neutral-800 dark:bg-neutral-800/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-700 dark:bg-neutral-700 dark:text-neutral-200">
                          {m.id}
                        </span>
                        <span className="truncate text-xs font-medium text-slate-800 dark:text-white">
                          {m.nickname || m.name}
                        </span>
                        {m.isAdmin && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                            <KeyRound className="h-2.5 w-2.5" />
                            Admin
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        ชื่อ: {m.name || "-"} • FB: {m.facebook || "-"} • เข้าร่วม{" "}
                        <b>{m.totalAttended}</b> ครั้ง
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingMember({
                            id: m.id,
                            name: m.name,
                            nickname: m.nickname,
                            facebook: m.facebook,
                            isAdmin: m.isAdmin,
                            newPassword: "",
                          })
                        }
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-neutral-700"
                        title="แก้ไขสมาชิก"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      {m.id !== adminUser.memberId && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteMember(m)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          title="ลบสมาชิก"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
       * TAB 5: SETTINGS, QR UPLOAD, TELEGRAM & BACKUP
       * ==================================================================== */}
      {tab === "settings" && (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveSettings}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900"
          >
            <h4 className="text-sm font-semibold text-emerald-950 dark:text-emerald-300">
              ข้อมูลบัญชีธนาคาร & QR Code รับโอน
            </h4>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                  ธนาคาร
                </label>
                <input
                  type="text"
                  value={settingsForm.bankName}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, bankName: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                  เลขบัญชี
                </label>
                <input
                  type="text"
                  value={settingsForm.accountNum}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, accountNum: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                  ชื่อบัญชี
                </label>
                <input
                  type="text"
                  value={settingsForm.accountName}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, accountName: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                  ค่าเข้าร่วมมาตรฐาน (บาท/คน)
                </label>
                <input
                  type="number"
                  value={settingsForm.defaultFeePerPerson}
                  onChange={(e) =>
                    setSettingsForm((s) => ({
                      ...s,
                      defaultFeePerPerson: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>
            </div>

            <InstantSlipUploader
              folder="qr"
              compact
              value={settingsForm.qrUrl}
              onChange={(url) => setSettingsForm((s) => ({ ...s, qrUrl: url }))}
              onPreview={(u) => onPreviewImage(u, "QR Code ปัจจุบัน")}
              label="รูป QR Code รับโอนเงิน (อัปโหลดเปลี่ยนใหม่ได้ทันที)"
            />

            <hr className="border-slate-100 dark:border-neutral-800" />

            <h4 className="text-sm font-semibold text-emerald-950 dark:text-emerald-300">
              การแจ้งเตือน Telegram & Google Sheet Mirror
            </h4>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={settingsForm.telegramEnabled}
                onChange={(e) =>
                  setSettingsForm((s) => ({
                    ...s,
                    telegramEnabled: e.target.checked,
                  }))
                }
                className="h-4 w-4 accent-emerald-700"
              />
              เปิดใช้งานการส่งแจ้งเตือนเข้ากลุ่ม Telegram อัตโนมัติ
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] ${
                  data.settings.telegramConfigured
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {data.settings.telegramConfigured
                  ? "เชื่อม Bot แล้ว"
                  : "ยังไม่ตั้ง Env Var"}
              </span>
            </label>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                ลิงก์เว็บหลัก (สำหรับแนบในข้อความ Telegram)
              </label>
              <input
                type="url"
                value={settingsForm.webAppUrl}
                onChange={(e) =>
                  setSettingsForm((s) => ({ ...s, webAppUrl: e.target.value }))
                }
                placeholder="https://slf-halaqah-tracker.vercel.app"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                  Google Sheet Mirror Webhook URL (ไม่บังคับ)
                </label>
                <input
                  type="url"
                  value={settingsForm.sheetSyncWebhookUrl}
                  onChange={(e) =>
                    setSettingsForm((s) => ({
                      ...s,
                      sheetSyncWebhookUrl: e.target.value,
                    }))
                  }
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-neutral-400">
                  Mirror Secret (ตรงกับสคริปต์ GAS)
                </label>
                <input
                  type="text"
                  value={settingsForm.sheetSyncSecret}
                  onChange={(e) =>
                    setSettingsForm((s) => ({
                      ...s,
                      sheetSyncSecret: e.target.value,
                    }))
                  }
                  placeholder="hlq-mirror-2026"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 py-2.5 text-sm font-medium text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {savingSettings ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              บันทึกการตั้งค่าระบบ
            </button>
          </form>

          {/* Action Utilities */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={testingTg}
              onClick={() => void handleSettingsAction("test_telegram")}
              className="flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-xs font-medium text-emerald-800 shadow-sm hover:bg-emerald-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-emerald-300"
            >
              <Send className="h-4 w-4" />
              ทดสอบส่ง Telegram
            </button>
            <button
              type="button"
              disabled={testingTg}
              onClick={() => void handleSettingsAction("run_daily_reminder")}
              className="flex items-center justify-center gap-2 rounded-xl border border-amber-200 bg-white px-4 py-3 text-xs font-medium text-amber-700 shadow-sm hover:bg-amber-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-amber-300"
            >
              <BellRing className="h-4 w-4" />
              รันแจ้งเตือนรายวันตอนนี้
            </button>
            <button
              type="button"
              onClick={handleExportSessionsCsv}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              ส่งออก CSV สรุปรอบทั้งหมด
            </button>
            <button
              type="button"
              onClick={() => void handleSettingsAction("export_backup")}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
            >
              <Download className="h-4 w-4 text-amber-600" />
              ดาวน์โหลดสำรองข้อมูล (JSON)
            </button>
          </div>
        </div>
      )}

      {/* ====================================================================
       * MODAL: WRAP-UP SESSION (สรุปผลฮลก.)
       * ==================================================================== */}
      {wrapUpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-4"
          onClick={() => setWrapUpOpen(false)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-neutral-800">
              <div>
                <h3 className="text-base font-semibold text-emerald-950 dark:text-emerald-300">
                  สรุปผลฮาลาเกาะห์ ครั้งที่ {wrapUpSessionId}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-neutral-400">
                  ตรวจสอบเวลา หน้าที่อ่าน เช็คชื่อ และการเงินก่อนกดยืนยัน
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWrapUpOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-500 dark:hover:bg-neutral-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {wuLoading ? (
              <div className="flex justify-center py-14">
                <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
              </div>
            ) : (
              <form
                onSubmit={handleSubmitWrapUp}
                className="flex flex-1 flex-col overflow-hidden"
              >
                <div className="flex-1 space-y-3.5 overflow-y-auto p-4 sm:p-5">
                  {/* 1. Date & Time */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-800/40">
                    <p className="mb-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-400">
                      1. วันที่และเวลา
                    </p>
                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[10px] font-medium text-slate-500">
                          วันที่
                        </label>
                        <input
                          type="date"
                          required
                          value={wuForm.date}
                          onChange={(e) =>
                            setWuForm((f) => ({ ...f, date: e.target.value }))
                          }
                          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-900"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-medium text-slate-500">
                          เวลาเริ่ม
                        </label>
                        <input
                          type="time"
                          required
                          value={wuForm.startTime}
                          onChange={(e) =>
                            setWuForm((f) => ({ ...f, startTime: e.target.value }))
                          }
                          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-900"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-medium text-slate-500">
                          เวลาจบ
                        </label>
                        <input
                          type="time"
                          required
                          value={wuForm.endTime}
                          onChange={(e) =>
                            setWuForm((f) => ({ ...f, endTime: e.target.value }))
                          }
                          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-900"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 2. Book & Pages */}
                  <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-800/40">
                    <p className="text-xs font-medium text-emerald-800 dark:text-emerald-400">
                      2. หนังสือและหน้าที่อ่าน
                    </p>
                    <input
                      type="text"
                      list="hlq-books"
                      required
                      value={wuForm.book}
                      onChange={(e) =>
                        setWuForm((f) => ({ ...f, book: e.target.value }))
                      }
                      placeholder="ชื่อหนังสือ"
                      className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-900"
                    />
                    <input
                      type="url"
                      value={wuForm.bookLink}
                      onChange={(e) =>
                        setWuForm((f) => ({ ...f, bookLink: e.target.value }))
                      }
                      placeholder="ลิงก์ไฟล์หนังสือ (ถ้ามี)"
                      className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-900"
                    />
                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[10px] font-medium text-slate-500">
                          หน้าเริ่ม *
                        </label>
                        <input
                          type="number"
                          required
                          value={wuForm.startPage}
                          onChange={(e) =>
                            setWuForm((f) => ({ ...f, startPage: e.target.value }))
                          }
                          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-center text-sm font-medium outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-900"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-medium text-slate-500">
                          หน้าจบ *
                        </label>
                        <input
                          type="number"
                          required
                          value={wuForm.endPage}
                          onChange={(e) =>
                            setWuForm((f) => ({ ...f, endPage: e.target.value }))
                          }
                          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-center text-sm font-medium outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-900"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-medium text-slate-500">
                          รวมหน้า
                        </label>
                        <div className="flex h-9 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-sm font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                          {wuTotalPages || "-"}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3. Attendance Check */}
                  <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-800/40">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-emerald-800 dark:text-emerald-400">
                        3. ยืนยันรายชื่อคนมาจริง
                      </p>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                          {wuAttendees.filter((a) => a.attended).length} /{" "}
                          {wuAttendees.length} คน
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setWuAttSearch("");
                            setWuExpandAtt(true);
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-[11px] font-medium text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                        >
                          <Maximize2 className="h-3 w-3" />
                          ดูรายชื่อเต็ม
                        </button>
                      </div>
                    </div>

                    {/* Clean Compact Walk-in row */}
                    <div className="flex gap-2">
                      <select
                        value={wuWalkInId}
                        onChange={(e) => setWuWalkInId(e.target.value)}
                        className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                      >
                        <option value="">+ เพิ่มสมาชิกที่ไม่ได้ลงชื่อ...</option>
                        {wuNotRegisteredMembers.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.nickname || m.name} ({m.name}) [{m.id}]
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!wuWalkInId || wuAddingPerson}
                        onClick={() => void handleWuAddWalkIn()}
                        className="inline-flex h-9 w-[4.8rem] shrink-0 items-center justify-center gap-1 rounded-lg bg-emerald-700 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        {wuAddingPerson ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        เพิ่ม
                      </button>
                    </div>

                    {/* Clean Compact Guest row */}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={wuGuestName}
                        onChange={(e) => setWuGuestName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && wuGuestName.trim()) {
                            e.preventDefault();
                            void handleAddGuest(
                              wrapUpSessionId,
                              wuGuestName,
                              wuGuestAmount,
                              true
                            );
                          }
                        }}
                        placeholder="+ แขกพิเศษ / คนนอก"
                        className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-amber-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={wuGuestAmount}
                        onChange={(e) => setWuGuestAmount(e.target.value)}
                        placeholder="฿ ยอด"
                        className="h-9 w-16 shrink-0 rounded-lg border border-slate-300 bg-white px-2 text-right text-xs outline-none focus:border-amber-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={!wuGuestName.trim() || wuAddingPerson}
                        onClick={() =>
                          void handleAddGuest(
                            wrapUpSessionId,
                            wuGuestName,
                            wuGuestAmount,
                            true
                          )
                        }
                        className="inline-flex h-9 w-[4.8rem] shrink-0 items-center justify-center gap-1 rounded-lg bg-amber-500 text-xs font-medium text-emerald-950 hover:bg-amber-600 disabled:opacity-50"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        แขก
                      </button>
                    </div>

                    <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                      {wuAttendees.map((a) => {
                        const gKey = getClientSlipGroupKey(a);
                        const isShared = wuComputedSlip.sharedKeys.has(gKey);
                        const peerNames = (wuComputedSlip.sharedNames.get(gKey) || []).filter(
                          (n) => n !== (a.nickname || a.name || a.id)
                        );
                        return (
                        <div
                          key={a.id}
                          className={`flex items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 transition dark:bg-neutral-900 ${
                            a.attended
                              ? "border-emerald-300/90 dark:border-emerald-800"
                              : "border-slate-200 dark:border-neutral-700"
                          }`}
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={a.attended}
                              onChange={() =>
                                setWuAttendees((prev) =>
                                  prev.map((x) =>
                                    x.id === a.id
                                      ? { ...x, attended: !x.attended }
                                      : x
                                  )
                                )
                              }
                              className="h-4 w-4 shrink-0 accent-emerald-700"
                            />
                            <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-neutral-100">
                              <span className="truncate">{a.name}</span>
                              {a.isGuest && (
                                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                                  แขก
                                </span>
                              )}
                              {isShared && (
                                <span
                                  title={
                                    peerNames.length
                                      ? `ใช้สลิปร่วมกับ: ${peerNames.join(", ")}`
                                      : "ใช้สลิปร่วมกัน"
                                  }
                                  className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-800 dark:bg-sky-900/50 dark:text-sky-300"
                                >
                                  สลิปร่วม
                                </span>
                              )}
                            </span>
                          </label>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <input
                              key={`wu-${a.id}-${a.slipAmount ?? "none"}`}
                              type="number"
                              step="0.01"
                              min="0"
                              defaultValue={
                                a.slipAmount !== null && a.slipAmount !== undefined
                                  ? String(a.slipAmount)
                                  : ""
                              }
                              onBlur={(e) =>
                                void handleUpdateRowSlipAmount(a, e.target.value, true)
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  e.currentTarget.blur();
                                }
                              }}
                              placeholder={`฿${a.slipUrl ? feePerPersonDefault : "-"}`}
                              title="ยอดโอนจริงในสลิป (ปล่อยว่าง=คิดตามค่าธรรมเนียมปกติ)"
                              className="h-7 w-16 rounded-md border border-slate-200 bg-slate-50 px-1.5 text-right text-[11px] font-medium text-slate-700 outline-none focus:border-emerald-500 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
                            />
                            {a.slipUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  onPreviewImage(a.slipUrl, `สลิปของ ${a.name}`)
                                }
                                className="rounded p-1 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                                title="ดูสลิป"
                              >
                                <Receipt className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleWuDeleteAttendee(a)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                              title="ลบออกจากรอบนี้"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* 4. Finance Summary */}
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/25">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-emerald-900 dark:text-emerald-300">
                        4. สรุปการเงินรอบนี้
                      </p>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openWuFinanceModal("รายจ่าย")}
                          className="inline-flex h-7 items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-[11px] font-medium text-white shadow-sm transition hover:bg-rose-700"
                        >
                          <Plus className="h-3 w-3" />
                          รายจ่าย
                        </button>
                        <button
                          type="button"
                          onClick={() => openWuFinanceModal("รายรับ")}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 text-[11px] font-medium text-emerald-800 transition hover:bg-emerald-50 dark:border-emerald-800 dark:bg-neutral-900 dark:text-emerald-300"
                        >
                          <Plus className="h-3 w-3" />
                          รายรับอื่น
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                      <div className="rounded-lg border border-emerald-100 bg-white p-2.5 dark:border-neutral-800 dark:bg-neutral-900">
                        <p className="text-[10px] text-slate-500">ยอดยกมา+รับ</p>
                        <p className="mt-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                          ฿
                          {(
                            wuFinance.prevBalance + wuRoundIncome
                          ).toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-lg border border-rose-100 bg-white p-2.5 dark:border-neutral-800 dark:bg-neutral-900">
                        <p className="text-[10px] text-slate-500">รายจ่าย</p>
                        <p className="mt-0.5 font-semibold text-rose-600 dark:text-rose-400">
                          ฿{wuRoundExpense.toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-lg border border-amber-100 bg-white p-2.5 dark:border-neutral-800 dark:bg-neutral-900">
                        <p className="text-[10px] text-slate-500">คงเหลือยกไป</p>
                        <p className="mt-0.5 font-semibold text-amber-600 dark:text-amber-400">
                          ฿{wuNetBalance.toLocaleString()}
                        </p>
                      </div>
                    </div>
                    <ul className="mt-2.5 space-y-1 text-[11px] text-slate-600 dark:text-neutral-400">
                      <li className="px-1">
                        • ยอดยกมา: ฿{wuFinance.prevBalance.toLocaleString()} |
                        โอนจากสลิป: ฿{wuLiveSlipIncome.toLocaleString()}
                        {wuComputedSlip.sharedKeys.size > 0 && (
                          <span className="ml-1 text-sky-700 dark:text-sky-400">
                            (รวมสลิปร่วม {wuComputedSlip.sharedKeys.size} กลุ่มไม่นับซ้ำ)
                          </span>
                        )}
                      </li>
                      {wuFinance.otherIncomes.map((i, idx) => (
                        <li
                          key={i.id || `inc-${idx}`}
                          className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200/70 bg-white px-2.5 py-1.5 text-emerald-800 dark:border-emerald-900/50 dark:bg-neutral-900 dark:text-emerald-300"
                        >
                          <span className="truncate">
                            + {i.itemName}: <b>฿{i.amount.toLocaleString()}</b>
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            {i.slipUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  onPreviewImage(i.slipUrl!, `สลิป: ${i.itemName}`)
                                }
                                className="rounded p-0.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                                title="ดูใบเสร็จ/สลิป"
                              >
                                <Receipt className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {i.id && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleWuDeleteFinance("รายรับ", i)
                                }
                                className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                                title="ลบรายการ"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </span>
                        </li>
                      ))}
                      {wuFinance.expenses.map((e, idx) => (
                        <li
                          key={e.id || `exp-${idx}`}
                          className="flex items-center justify-between gap-2 rounded-lg border border-rose-200/70 bg-white px-2.5 py-1.5 text-rose-600 dark:border-rose-900/50 dark:bg-neutral-900 dark:text-rose-400"
                        >
                          <span className="truncate">
                            - {e.itemName}: <b>฿{e.amount.toLocaleString()}</b>
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            {e.slipUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  onPreviewImage(e.slipUrl!, `ใบเสร็จ: ${e.itemName}`)
                                }
                                className="rounded p-0.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                title="ดูใบเสร็จ/สลิป"
                              >
                                <Receipt className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {e.id && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleWuDeleteFinance("รายจ่าย", e)
                                }
                                className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                                title="ลบรายการ"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </span>
                        </li>
                      ))}
                      {wuFinance.otherIncomes.length === 0 &&
                        wuFinance.expenses.length === 0 && (
                          <li className="px-1 text-[10px] text-slate-400">
                            ยังไม่มีรายจ่ายหรือรายรับอื่นในรอบนี้ กดปุ่มด้านบนเพื่อเพิ่มได้เลย
                          </li>
                        )}
                    </ul>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={wuForm.sendTelegram}
                      onChange={(e) =>
                        setWuForm((f) => ({ ...f, sendTelegram: e.target.checked }))
                      }
                      className="h-4 w-4 accent-emerald-700"
                    />
                    ส่งสรุปผลเข้ากลุ่ม Telegram ทันที
                  </label>
                </div>

                <div className="border-t border-slate-100 p-4 dark:border-neutral-800">
                  <button
                    type="submit"
                    disabled={wuSubmitting}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-medium text-emerald-950 shadow-md hover:bg-amber-600 disabled:opacity-60"
                  >
                    {wuSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    บันทึกและสรุปผลฮาลาเกาะห์
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
       * SUB-MODAL: FULL-VIEW ATTENDANCE CHECKLIST (เห็นรายชื่อทั้งหมด + ติ๊กง่าย)
       * ==================================================================== */}
      {wrapUpOpen && wuExpandAtt && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
          onClick={() => setWuExpandAtt(false)}
        >
          <div
            className="flex h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-neutral-800">
              <div>
                <h3 className="text-base font-semibold text-emerald-950 dark:text-emerald-300">
                  เช็คชื่อทั้งหมด (ครั้งที่ {wrapUpSessionId})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-neutral-400">
                  มาจริง{" "}
                  <b className="text-amber-600 dark:text-amber-400">
                    {wuAttendees.filter((a) => a.attended).length}
                  </b>{" "}
                  / {wuAttendees.length} คน — แตะชื่อสมาชิกด้านล่างเพื่อเพิ่มได้ทันที
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWuExpandAtt(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-500 dark:hover:bg-neutral-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2.5 border-b border-slate-100 p-4 dark:border-neutral-800">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={wuAttSearch}
                  onChange={(e) => setWuAttSearch(e.target.value)}
                  placeholder="ค้นหาชื่อเล่น / ชื่อจริง / Facebook..."
                  className="h-9 w-full rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-3 text-xs outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={wuGuestName}
                  onChange={(e) => setWuGuestName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && wuGuestName.trim()) {
                      e.preventDefault();
                      void handleAddGuest(
                        wrapUpSessionId,
                        wuGuestName,
                        wuGuestAmount,
                        true
                      );
                    }
                  }}
                  placeholder="+ แขกพิเศษ / คนนอก (ไม่ลงทะเบียนสมาชิก)"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-amber-500 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={wuGuestAmount}
                  onChange={(e) => setWuGuestAmount(e.target.value)}
                  placeholder="฿ ยอด"
                  className="h-9 w-16 shrink-0 rounded-lg border border-slate-300 bg-white px-2 text-right text-xs outline-none focus:border-amber-500 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
                <button
                  type="button"
                  disabled={!wuGuestName.trim() || wuAddingPerson}
                  onClick={() =>
                    void handleAddGuest(
                      wrapUpSessionId,
                      wuGuestName,
                      wuGuestAmount,
                      true
                    )
                  }
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-3 text-xs font-medium text-emerald-950 hover:bg-amber-600 disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  แขก
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {/* Registered / Added in this session */}
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  รายชื่อในรอบนี้ ({wuAttendees.length})
                </p>
                <div className="space-y-1.5">
                  {wuAttendees
                    .filter((a) => {
                      const q = wuAttSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        a.name.toLowerCase().includes(q) ||
                        a.nickname.toLowerCase().includes(q) ||
                        a.facebook.toLowerCase().includes(q)
                      );
                    })
                    .map((a) => {
                      const gKey = getClientSlipGroupKey(a);
                      const isShared = wuComputedSlip.sharedKeys.has(gKey);
                      return (
                        <div
                          key={`full-${a.id}`}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${
                            a.attended
                              ? "border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/25"
                              : "border-slate-200 bg-white dark:border-neutral-800 dark:bg-neutral-900"
                          }`}
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                            <input
                              type="checkbox"
                              checked={a.attended}
                              onChange={() =>
                                setWuAttendees((prev) =>
                                  prev.map((x) =>
                                    x.id === a.id
                                      ? { ...x, attended: !x.attended }
                                      : x
                                  )
                                )
                              }
                              className="h-5 w-5 shrink-0 accent-emerald-700"
                            />
                            <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm font-medium text-slate-800 dark:text-neutral-100">
                              <span className="truncate">{a.name}</span>
                              {a.isGuest && (
                                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                                  แขก
                                </span>
                              )}
                              {isShared && (
                                <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-800 dark:bg-sky-900/50 dark:text-sky-300">
                                  สลิปร่วม
                                </span>
                              )}
                            </span>
                          </label>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <input
                              key={`full-amt-${a.id}-${a.slipAmount ?? "none"}`}
                              type="number"
                              step="0.01"
                              min="0"
                              defaultValue={
                                a.slipAmount !== null && a.slipAmount !== undefined
                                  ? String(a.slipAmount)
                                  : ""
                              }
                              onBlur={(e) =>
                                void handleUpdateRowSlipAmount(a, e.target.value, true)
                              }
                              placeholder={`฿${a.slipUrl ? feePerPersonDefault : "-"}`}
                              className="h-8 w-16 rounded-lg border border-slate-200 bg-white px-1.5 text-right text-xs font-medium outline-none focus:border-emerald-500 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
                            />
                            {a.slipUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  onPreviewImage(a.slipUrl, `สลิปของ ${a.name}`)
                                }
                                className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-100/60 dark:hover:bg-emerald-950/40"
                                title="ดูสลิป"
                              >
                                <Receipt className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleWuDeleteAttendee(a)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                              title="ลบออก"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* All other existing members for 1-tap Walk-in */}
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-neutral-400">
                  สมาชิกอื่นที่ยังไม่ลงชื่อ ({wuNotRegisteredMembers.length}) — แตะเพื่อเพิ่มทันที
                </p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {wuNotRegisteredMembers
                    .filter((m) => {
                      const q = wuAttSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        m.name.toLowerCase().includes(q) ||
                        m.nickname.toLowerCase().includes(q) ||
                        m.facebook.toLowerCase().includes(q) ||
                        m.id.toLowerCase().includes(q)
                      );
                    })
                    .map((m) => (
                      <button
                        key={`mem-${m.id}`}
                        type="button"
                        disabled={wuAddingPerson}
                        onClick={() => void handleWuAddWalkIn(m.id)}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs transition hover:border-emerald-400 hover:bg-emerald-50 disabled:opacity-50 dark:border-neutral-800 dark:bg-neutral-800/50 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/30"
                      >
                        <span className="min-w-0 truncate">
                          <span className="font-medium text-slate-800 dark:text-neutral-100">
                            {m.nickname || m.name}
                          </span>
                          <span className="ml-1.5 text-[10px] text-slate-500 dark:text-neutral-400">
                            ({m.name})
                          </span>
                        </span>
                        <Plus className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      </button>
                    ))}
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 p-4 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => setWuExpandAtt(false)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-emerald-900"
              >
                <CheckCircle2 className="h-4 w-4" />
                เสร็จสิ้น ({wuAttendees.filter((a) => a.attended).length} คนมาจริง)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
       * SUB-MODAL: QUICK ADD EXPENSE / INCOME FROM WRAP-UP
       * ==================================================================== */}
      {wrapUpOpen && wuFinModalOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          onClick={() => setWuFinModalOpen(false)}
        >
          <form
            onSubmit={handleWuSaveFinance}
            className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-neutral-800">
              <div>
                <h3 className="text-base font-semibold text-emerald-950 dark:text-emerald-300">
                  เพิ่มรายการการเงิน (ครั้งที่ {wrapUpSessionId})
                </h3>
                <p className="text-[11px] text-slate-500">
                  บันทึกแล้วจะอัปเดตยอดสรุปผลรอบนี้ให้ทันที
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWuFinModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-500 dark:hover:bg-neutral-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setWuFinType("รายจ่าย")}
                className={`rounded-xl py-2 text-xs font-medium transition ${
                  wuFinType === "รายจ่าย"
                    ? "bg-rose-600 text-white shadow-sm"
                    : "border border-slate-200 bg-slate-50 text-slate-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                }`}
              >
                รายจ่าย
              </button>
              <button
                type="button"
                onClick={() => setWuFinType("รายรับ")}
                className={`rounded-xl py-2 text-xs font-medium transition ${
                  wuFinType === "รายรับ"
                    ? "bg-emerald-700 text-white shadow-sm"
                    : "border border-slate-200 bg-slate-50 text-slate-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                }`}
              >
                รายรับอื่น
              </button>
            </div>

            {/* Quick Suggestion Chips */}
            <div className="flex flex-wrap gap-1.5">
              {(wuFinType === "รายจ่าย"
                ? ["ขนม", "ชา/น้ำดื่ม", "อาหาร", "ค่าสถานที่", "อุปกรณ์"]
                : ["บริจาคสมทบ", "ส่วนต่างคงเหลือ", "สนับสนุนค่าอาหาร"]
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setWuFinName(preset)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    wuFinName === preset
                      ? wuFinType === "รายจ่าย"
                        ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
                        : "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                required
                value={wuFinName}
                onChange={(e) => setWuFinName(e.target.value)}
                placeholder={
                  wuFinType === "รายจ่าย"
                    ? "ชื่อรายการ (เช่น ขนม, ชา)"
                    : "ชื่อรายการ (เช่น บริจาค)"
                }
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600 sm:col-span-2 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={wuFinAmount}
                onChange={(e) => setWuFinAmount(e.target.value)}
                placeholder="บาท"
                className="rounded-xl border border-slate-300 px-3 py-2 text-right text-sm outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
            </div>

            <InstantSlipUploader
              folder="finance"
              compact
              value={wuFinSlipUrl}
              onChange={setWuFinSlipUrl}
              onPreview={(u) => onPreviewImage(u, "ใบเสร็จ/สลิป")}
              label="แนบใบเสร็จ / สลิป (ถ้ามี — อัปโหลดทันที)"
            />

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setWuFinModalOpen(false)}
                className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={wuFinSaving}
                className={`flex flex-[2] items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-medium text-white shadow-sm disabled:opacity-60 ${
                  wuFinType === "รายจ่าย"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-emerald-700 hover:bg-emerald-800"
                }`}
              >
                {wuFinSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                บันทึกรายการ
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ====================================================================
       * MODAL: EDIT ANY SESSION
       * ==================================================================== */}
      {editingSession && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setEditingSession(null)}
        >
          <form
            onSubmit={handleSaveEditSession}
            className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-neutral-800">
              <h3 className="text-base font-semibold text-emerald-950 dark:text-emerald-300">
                แก้ไขข้อมูล ครั้งที่ {editingSession.id}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSession(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-rose-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block font-semibold">วันที่</label>
                  <input
                    type="date"
                    required
                    value={editForm.date}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, date: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-neutral-700 dark:bg-neutral-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">เริ่ม</label>
                  <input
                    type="time"
                    value={editForm.startTime}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, startTime: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-neutral-700 dark:bg-neutral-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">จบ</label>
                  <input
                    type="time"
                    value={editForm.endTime}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, endTime: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-neutral-700 dark:bg-neutral-800"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold">สถานที่</label>
                <input
                  type="text"
                  list="hlq-locations"
                  value={editForm.location}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, location: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 dark:border-neutral-700 dark:bg-neutral-800"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold">หนังสือ</label>
                <input
                  type="text"
                  list="hlq-books"
                  value={editForm.book}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, book: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 dark:border-neutral-700 dark:bg-neutral-800"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold">ลิงก์หนังสือ</label>
                <input
                  type="url"
                  value={editForm.bookLink}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, bookLink: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 dark:border-neutral-700 dark:bg-neutral-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-semibold">หน้าเริ่ม</label>
                  <input
                    type="number"
                    value={editForm.startPage}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, startPage: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 dark:border-neutral-700 dark:bg-neutral-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">หน้าจบ</label>
                  <input
                    type="number"
                    value={editForm.endPage}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, endPage: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 dark:border-neutral-700 dark:bg-neutral-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block font-semibold">รายรับ</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editForm.income}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, income: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-neutral-700 dark:bg-neutral-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">รายจ่าย</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editForm.expense}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, expense: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-neutral-700 dark:bg-neutral-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">คงเหลือ</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editForm.balance}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        balance: e.target.value,
                        manualBalance: true,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-neutral-700 dark:bg-neutral-800"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={editForm.recalculateFollowing}
                  onChange={(e) =>
                    setEditForm((f) => ({
                      ...f,
                      recalculateFollowing: e.target.checked,
                    }))
                  }
                  className="accent-emerald-700"
                />
                คำนวณยอดคงเหลือรอบถัดไปให้อัตโนมัติ
              </label>
            </div>
            <div className="border-t border-slate-100 p-4 dark:border-neutral-800">
              <button
                type="submit"
                disabled={editSaving}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 py-2.5 text-sm font-medium text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                {editSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                บันทึกการแก้ไข
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ====================================================================
       * MODAL: EDIT FINANCE RECORD
       * ==================================================================== */}
      {editingFinance && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setEditingFinance(null)}
        >
          <form
            onSubmit={handleUpdateFinance}
            className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-emerald-950 dark:text-emerald-300">
                แก้ไขรายการการเงิน
              </h3>
              <button
                type="button"
                onClick={() => setEditingFinance(null)}
                className="text-slate-400 hover:text-rose-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <select
              value={editingFinance.type}
              onChange={(e) =>
                setEditingFinance((f) =>
                  f ? { ...f, type: e.target.value as "รายรับ" | "รายจ่าย" } : null
                )
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-800"
            >
              <option value="รายรับ">รายรับ</option>
              <option value="รายจ่าย">รายจ่าย</option>
            </select>
            <input
              type="text"
              required
              value={editingFinance.itemName}
              onChange={(e) =>
                setEditingFinance((f) =>
                  f ? { ...f, itemName: e.target.value } : null
                )
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-800"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.01"
                required
                value={editingFinance.amount}
                onChange={(e) =>
                  setEditingFinance((f) =>
                    f ? { ...f, amount: Number(e.target.value) } : null
                  )
                }
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-800"
              />
              <input
                type="number"
                value={editingFinance.sessionId}
                onChange={(e) =>
                  setEditingFinance((f) =>
                    f ? { ...f, sessionId: Number(e.target.value) } : null
                  )
                }
                placeholder="ครั้งที่"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-800"
              />
            </div>
            <InstantSlipUploader
              folder="finance"
              compact
              value={editingFinance.slipUrl}
              onChange={(url) =>
                setEditingFinance((f) => (f ? { ...f, slipUrl: url } : null))
              }
              onPreview={(u) => onPreviewImage(u, "ใบเสร็จ/สลิป")}
              label="ใบเสร็จ / สลิป"
            />
            <button
              type="submit"
              disabled={savingFin}
              className="w-full rounded-xl bg-emerald-800 py-2.5 text-sm font-medium text-white hover:bg-emerald-900"
            >
              บันทึกการแก้ไข
            </button>
          </form>
        </div>
      )}

      {/* ====================================================================
       * MODAL: EDIT MEMBER
       * ==================================================================== */}
      {editingMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setEditingMember(null)}
        >
          <form
            onSubmit={handleSaveEditMember}
            className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-emerald-950 dark:text-emerald-300">
                แก้ไขสมาชิก {editingMember.id}
              </h3>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="text-slate-400 hover:text-rose-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              type="text"
              required
              value={editingMember.name}
              onChange={(e) =>
                setEditingMember((m) => (m ? { ...m, name: e.target.value } : null))
              }
              placeholder="ชื่อจริง"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-800"
            />
            <input
              type="text"
              required
              value={editingMember.nickname}
              onChange={(e) =>
                setEditingMember((m) =>
                  m ? { ...m, nickname: e.target.value } : null
                )
              }
              placeholder="ชื่อเล่น"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-800"
            />
            <input
              type="text"
              value={editingMember.facebook}
              onChange={(e) =>
                setEditingMember((m) =>
                  m ? { ...m, facebook: e.target.value } : null
                )
              }
              placeholder="Facebook"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-800"
            />
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={editingMember.isAdmin}
                onChange={(e) =>
                  setEditingMember((m) =>
                    m ? { ...m, isAdmin: e.target.checked } : null
                  )
                }
                className="accent-emerald-700"
              />
              สิทธิ์ผู้ดูแลระบบ (Admin)
            </label>
            {editingMember.isAdmin && (
              <input
                type="password"
                value={editingMember.newPassword}
                onChange={(e) =>
                  setEditingMember((m) =>
                    m ? { ...m, newPassword: e.target.value } : null
                  )
                }
                placeholder="ตั้งรหัสผ่านใหม่ (เว้นว่างหากใช้รหัสเดิม)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800"
              />
            )}
            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-800 py-2.5 text-sm font-medium text-white hover:bg-emerald-900"
            >
              บันทึกข้อมูลสมาชิก
            </button>
          </form>
        </div>
      )}

      {/* Shared Datalists */}
      <datalist id="hlq-locations">
        {data.locations.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
      <datalist id="hlq-books">
        {data.books.map((b) => (
          <option key={b} value={b} />
        ))}
      </datalist>
    </div>
  );
}
