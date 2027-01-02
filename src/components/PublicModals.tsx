"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  Receipt,
  Search,
  Sparkles,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type {
  PublicDashboardResponse,
  PublicMember,
  SlipMeta,
} from "@/types/halaqah";
import { BankCard } from "./BankCard";
import { InstantSlipUploader } from "./InstantSlipUploader";
import { toClientPreviewUrl } from "./ImageLightbox";

/* ============================================================================
 * 1. REGISTRATION MODAL (ลงชื่อเข้าร่วม + แนบสลิปอัปโหลดทันที + สมัครสมาชิกใหม่ในหน้าเดียว)
 * ============================================================================ */
interface RegistrationModalProps {
  open: boolean;
  data: PublicDashboardResponse;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onPreviewImage: (url: string, title?: string) => void;
}

export function RegistrationModal({
  open,
  data,
  onClose,
  onSuccess,
  onError,
  onPreviewImage,
}: RegistrationModalProps) {
  const sessionId = data.upcomingSession?.id ?? data.allSessions[0]?.id ?? 0;
  const [search, setSearch] = useState("");
  const [selectedMember, setSelectedMember] = useState<PublicMember | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [existingSlip, setExistingSlip] = useState("");
  const [hasExistingSlip, setHasExistingSlip] = useState(false);
  const [slipUrl, setSlipUrl] = useState("");
  const [slipMeta, setSlipMeta] = useState<SlipMeta | null>(null);
  const [slipAmount, setSlipAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Inline first-time member registration
  const [creatingMember, setCreatingMember] = useState(false);
  const [nmName, setNmName] = useState("");
  const [nmNickname, setNmNickname] = useState("");
  const [nmFacebook, setNmFacebook] = useState("");
  const [savingMember, setSavingMember] = useState(false);
  const [localMembers, setLocalMembers] = useState<PublicMember[]>(data.members);

  useEffect(() => {
    setLocalMembers(data.members);
  }, [data.members]);

  useEffect(() => {
    if (!open) {
      setSearch("");
      setSelectedMember(null);
      setExistingSlip("");
      setHasExistingSlip(false);
      setSlipUrl("");
      setSlipMeta(null);
      setSlipAmount("");
      setShowDropdown(false);
      setCreatingMember(false);
      setNmName("");
      setNmNickname("");
      setNmFacebook("");
    }
  }, [open]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return localMembers.slice(0, 12);
    return localMembers
      .filter(
        (m) =>
          m.facebook.toLowerCase().includes(q) ||
          m.nickname.toLowerCase().includes(q) ||
          m.name.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [localMembers, search]);

  async function pickMember(m: PublicMember) {
    setSelectedMember(m);
    setSearch(`${m.facebook || m.nickname} (${m.name})`);
    setShowDropdown(false);
    setExistingSlip("");
    setHasExistingSlip(false);
    try {
      const res = await fetch(
        `/api/register?sessionId=${sessionId}&memberId=${encodeURIComponent(m.id)}`
      );
      if (res.ok) {
        const json = await res.json();
        if (json.registered && (json.hasSlip || json.slipUrl)) {
          setHasExistingSlip(true);
          if (json.slipUrl) setExistingSlip(json.slipUrl);
        }
      }
    } catch {
      // ignore
    }
  }

  async function handleCreateMember(e: React.FormEvent) {
    e.preventDefault();
    if (!nmName.trim() || !nmNickname.trim()) return;
    setSavingMember(true);
    try {
      const res = await fetch("/api/members/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: nmName.trim(),
          nickname: nmNickname.trim(),
          facebook: nmFacebook.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "ลงทะเบียนสมาชิกใหม่ไม่สำเร็จ");
      }
      const created = json.member as PublicMember;
      setLocalMembers((prev) => [...prev, created]);
      await pickMember(created);
      setCreatingMember(false);
      setNmName("");
      setNmNickname("");
      setNmFacebook("");
    } catch (err) {
      onError(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setSavingMember(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedMember) {
      onError("กรุณาเลือกชื่อสมาชิกจากรายการ หรือลงทะเบียนเข้าร่วมครั้งแรก");
      return;
    }
    setSubmitting(true);
    try {
      const parsedSlipAmt =
        slipAmount.trim() !== "" && !isNaN(Number(slipAmount)) && Number(slipAmount) >= 0
          ? Number(slipAmount)
          : undefined;
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          memberId: selectedMember.id,
          slipUrl,
          slipAmount: slipUrl ? parsedSlipAmt : undefined,
          slipRef: slipUrl ? slipMeta?.refCode || "" : "",
          slipSender: slipUrl ? slipMeta?.senderName || "" : "",
          slipTransferTime: slipUrl ? slipMeta?.transferTime || "" : "",
          mode: "register",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "ไม่สามารถบันทึกการลงชื่อได้");
      }
      onSuccess(json.message || "ลงชื่อเข้าร่วมสำเร็จ!");
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setSubmitting(false);
    }
  }

  if (!open || !data.upcomingSession) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-neutral-800">
          <div>
            <h3 className="text-lg font-semibold text-emerald-950 dark:text-emerald-300">
              ลงชื่อเข้าร่วม ฮลก. ครั้งที่ {data.upcomingSession.id}
            </h3>
            <p className="text-xs text-slate-500 dark:text-neutral-400">
              {data.upcomingSession.dateDisplay} ({data.upcomingSession.dayName}) •{" "}
              {data.upcomingSession.startTime} - {data.upcomingSession.endTime} น.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-rose-500 dark:hover:bg-neutral-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Member Picker OR Inline New Member */}
          {!creatingMember ? (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                  ค้นหาชื่อของคุณ (ชื่อเล่น / ชื่อจริง / Facebook)
                </label>
                <button
                  type="button"
                  onClick={() => setCreatingMember(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 hover:text-amber-700 dark:text-amber-400"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  เข้าร่วมครั้งแรก?
                </button>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onFocus={() => setShowDropdown(true)}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setSelectedMember(null);
                    setExistingSlip("");
                    setShowDropdown(true);
                  }}
                  placeholder="พิมพ์ชื่อเล่น หรือ Facebook เพื่อค้นหา..."
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-9 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setSelectedMember(null);
                      setExistingSlip("");
                      setShowDropdown(true);
                    }}
                    className="absolute right-3 top-3 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}

                {showDropdown && !selectedMember && (
                  <ul className="absolute z-20 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-800">
                    {filteredMembers.length > 0 ? (
                      filteredMembers.map((m) => (
                        <li key={m.id}>
                          <button
                            type="button"
                            onClick={() => void pickMember(m)}
                            className="flex w-full items-center justify-between border-b border-slate-100 px-3.5 py-2.5 text-left text-sm transition last:border-0 hover:bg-emerald-50 dark:border-neutral-700/70 dark:hover:bg-neutral-700"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                                {m.nickname || m.name}
                              </span>
                              {m.facebook && (
                                <span className="ml-1.5 text-xs text-slate-500 dark:text-neutral-400">
                                  • {m.facebook}
                                </span>
                              )}
                            </div>
                            <span className="ml-2 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-500 dark:bg-neutral-900 dark:text-neutral-400">
                              {m.id}
                            </span>
                          </button>
                        </li>
                      ))
                    ) : (
                      <li className="p-3 text-center text-xs text-slate-500">
                        ไม่พบรายชื่อ —{" "}
                        <button
                          type="button"
                          onClick={() => setCreatingMember(true)}
                          className="font-medium text-amber-600 underline"
                        >
                          กดเพื่อลงทะเบียนเข้าร่วมครั้งแรก
                        </button>
                      </li>
                    )}
                  </ul>
                )}
              </div>

              {selectedMember && (
                <div className="mt-2 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs dark:border-emerald-800 dark:bg-emerald-950/40">
                  <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="mr-1 inline h-4 w-4" />
                    เลือกแล้ว: {selectedMember.nickname} ({selectedMember.name})
                  </span>
                  <span className="font-mono text-[11px] text-emerald-700/80 dark:text-emerald-400">
                    {selectedMember.id}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleCreateMember}
              className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900/60 dark:bg-amber-950/20"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-amber-900 dark:text-amber-300">
                  ลงทะเบียนสมาชิกใหม่ (เข้าร่วมครั้งแรก)
                </h4>
                <button
                  type="button"
                  onClick={() => setCreatingMember(false)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-700"
                >
                  ยกเลิก
                </button>
              </div>
              <input
                type="text"
                required
                value={nmName}
                onChange={(e) => setNmName(e.target.value)}
                placeholder="ชื่อจริง *"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
              <input
                type="text"
                required
                value={nmNickname}
                onChange={(e) => setNmNickname(e.target.value)}
                placeholder="ชื่อเล่น (แสดงในรายชื่อ) *"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
              <input
                type="text"
                value={nmFacebook}
                onChange={(e) => setNmFacebook(e.target.value)}
                placeholder="ชื่อ Facebook (ถ้ามี)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
              <button
                type="submit"
                disabled={savingMember}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-sm font-medium text-emerald-950 shadow-sm transition hover:bg-amber-600 disabled:opacity-60"
              >
                {savingMember && <Loader2 className="h-4 w-4 animate-spin" />}
                สร้างรหัสสมาชิกและเลือกชื่อนี้
              </button>
            </form>
          )}

          {/* Existing slip notice */}
          {hasExistingSlip && !slipUrl && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-800 dark:bg-emerald-950/30">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                  คุณแนบสลิปไว้แล้วในรอบนี้
                </span>
                {existingSlip && (
                  <button
                    type="button"
                    onClick={() => onPreviewImage(existingSlip, "สลิปที่แนบไว้แล้ว")}
                    className="text-xs font-semibold text-emerald-700 underline dark:text-emerald-400"
                  >
                    ดูรูปเต็ม
                  </button>
                )}
              </div>
              {existingSlip && (
                <div className="mt-2 h-28 overflow-hidden rounded-lg border border-emerald-200 bg-white dark:border-neutral-700 dark:bg-neutral-900">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={toClientPreviewUrl(existingSlip)}
                    alt="สลิปเดิม"
                    className="h-full w-full object-contain"
                  />
                </div>
              )}
              <p className="mt-1 text-[11px] text-slate-500">
                * แนบรูปใหม่ด้านล่างเพื่อเปลี่ยนสลิปได้ทันที
              </p>
            </div>
          )}

          {/* Bank Details */}
          <BankCard
            bankName={data.settings.bankName}
            accountName={data.settings.accountName}
            accountNum={data.settings.accountNum}
            qrUrl={data.settings.qrUrl}
            qrImageUrl={data.settings.qrImageUrl}
            feePerPerson={data.settings.defaultFeePerPerson}
            onPreviewQr={(u, t) => onPreviewImage(u, t)}
          />

          {/* Instant Slip Uploader */}
          <InstantSlipUploader
            folder="slips"
            value={slipUrl}
            onChange={(url) => {
              setSlipUrl(url);
              if (!url) {
                setSlipMeta(null);
                setSlipAmount("");
              }
            }}
            onSlipMeta={(meta) => {
              setSlipMeta(meta);
              if (meta.parsed && meta.amount !== null && meta.amount > 0) {
                setSlipAmount(String(meta.amount));
              }
            }}
            onPreview={(u) => onPreviewImage(u, "ตัวอย่างสลิป")}
            label="สลิปโอนเงิน (ไม่บังคับ — แนบแล้วอัปโหลดทันที)"
          />

          {slipUrl && (
            <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/25">
              {slipMeta?.parsed && slipMeta.amount !== null && slipMeta.amount > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  <span>
                    อ่านยอดสลิปได้: <b>฿{slipMeta.amount.toLocaleString()}</b>
                  </span>
                  {slipMeta.refCode && (
                    <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-neutral-900 dark:text-neutral-300">
                      Ref: {slipMeta.refCode.slice(-8)}
                    </span>
                  )}
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-700 dark:text-neutral-300">
                  ยอดโอนจริงในสลิป (บาท)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={slipAmount}
                  onChange={(e) => setSlipAmount(e.target.value)}
                  placeholder={String(data.settings.defaultFeePerPerson || 30)}
                  className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-right text-sm font-medium outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-neutral-400">
                * หากโอนรวมกับเพื่อน/มาด้วยกัน สามารถใช้สลิปเดียวกันได้ ระบบจะรวมกลุ่มและไม่นับยอดซ้ำให้อัตโนมัติ
              </p>
            </div>
          )}
        </div>

        {/* Footer Submit */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-slate-100 bg-slate-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-950/60"
        >
          <button
            type="submit"
            disabled={submitting || !selectedMember}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 py-3 text-base font-medium text-white shadow-md transition hover:bg-emerald-900 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-400"
          >
            {submitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                กำลังบันทึก...
              </>
            ) : (
              <>
                <CheckCircle2 className="h-5 w-5" />
                {slipUrl ? "ยืนยันการลงชื่อ + สลิป" : "ยืนยันการลงชื่อ"}
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. QUICK INSTANT SLIP MODAL (แนบสลิปแล้วอัพ+บันทึกทันทีในขั้นตอนเดียว!)
 * ============================================================================ */
interface QuickSlipModalProps {
  open: boolean;
  data: PublicDashboardResponse;
  initialMemberId?: string | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onPreviewImage: (url: string, title?: string) => void;
}

export function QuickSlipModal({
  open,
  data,
  initialMemberId,
  onClose,
  onSuccess,
  onError,
  onPreviewImage,
}: QuickSlipModalProps) {
  const up = data.upcomingSession;
  const [selectedMemberId, setSelectedMemberId] = useState<string>("");
  const [showAll, setShowAll] = useState(false);
  const [uploadedUrl, setUploadedUrl] = useState("");
  const [slipMeta, setSlipMeta] = useState<SlipMeta | null>(null);
  const [slipAmount, setSlipAmount] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedMemberId(initialMemberId || "");
      setUploadedUrl("");
      setSlipMeta(null);
      setSlipAmount("");
      setShowAll(false);
    }
  }, [open, initialMemberId]);

  if (!open || !up) return null;

  const list = showAll
    ? up.attendees
    : up.attendees.filter((a) => !a.hasSlip);
  const selectedAttendee = up.attendees.find(
    (a) => a.memberId === selectedMemberId
  );

  async function handleConfirmSlip() {
    if (!selectedAttendee || !up || !uploadedUrl) return;
    setSaving(true);
    try {
      const parsedSlipAmt =
        slipAmount.trim() !== "" &&
        !isNaN(Number(slipAmount)) &&
        Number(slipAmount) >= 0
          ? Number(slipAmount)
          : undefined;
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: up.id,
          memberId: selectedAttendee.memberId,
          slipUrl: uploadedUrl,
          slipAmount: parsedSlipAmt,
          slipRef: slipMeta?.refCode || "",
          slipSender: slipMeta?.senderName || "",
          slipTransferTime: slipMeta?.transferTime || "",
          mode: "late_slip",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "ไม่สามารถบันทึกสลิปได้");
      }
      onSuccess(
        json.message ||
          `ส่งสลิปของ "${selectedAttendee.name}" ยืนยันเรียบร้อยแล้ว!`
      );
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-neutral-800">
          <div>
            <h3 className="flex items-center gap-2 text-lg font-semibold text-emerald-950 dark:text-emerald-300">
              <Receipt className="h-5 w-5 text-amber-500" />
              แนบสลิปยืนยัน
            </h3>
            <p className="text-xs text-slate-500 dark:text-neutral-400">
              เลือกชื่อ แนบสลิป ตรวจสอบรูปและยอดเงิน แล้วกดยืนยัน
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-rose-500 dark:hover:bg-neutral-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Step 1: Select Name */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700 dark:text-neutral-300">
                1. เลือกชื่อของคุณ
              </span>
              {up.attendees.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  className="text-[11px] font-semibold text-emerald-700 underline dark:text-emerald-400"
                >
                  {showAll ? "แสดงเฉพาะยังไม่แนบสลิป" : "แสดงทุกคน (เปลี่ยนสลิป)"}
                </button>
              )}
            </div>

            {list.length === 0 ? (
              <div className="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/40 py-6 text-center dark:border-neutral-700 dark:bg-neutral-800/40">
                <CheckCircle2 className="mx-auto mb-1.5 h-8 w-8 text-emerald-500" />
                <p className="text-xs font-semibold text-slate-600 dark:text-neutral-300">
                  ผู้ลงชื่อทุกคนแนบสลิปครบแล้ว!
                </p>
              </div>
            ) : (
              <div className="grid max-h-44 grid-cols-2 gap-2 overflow-y-auto rounded-xl bg-slate-50 p-2 dark:bg-neutral-950/60">
                {list.map((u) => {
                  const active = selectedMemberId === u.memberId;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        setSelectedMemberId(u.memberId);
                        setUploadedUrl("");
                        setSlipMeta(null);
                        setSlipAmount("");
                      }}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition ${
                        active
                          ? "border-emerald-600 bg-emerald-700 text-white shadow-sm"
                          : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
                      }`}
                    >
                      <span className="truncate">{u.name}</span>
                      {u.hasSlip && (
                        <CheckCircle2
                          className={`ml-1 h-3.5 w-3.5 shrink-0 ${
                            active ? "text-amber-300" : "text-emerald-500"
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Step 2: Bank Card + Instant 1-Tap Upload & Save */}
          {selectedAttendee && (
            <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-neutral-800">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-amber-600 dark:text-amber-400">
                  2. แนบสลิปให้: {selectedAttendee.name}
                </p>
                {saving && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    กำลังบันทึกยืนยัน...
                  </span>
                )}
              </div>

              <BankCard
                bankName={data.settings.bankName}
                accountName={data.settings.accountName}
                accountNum={data.settings.accountNum}
                qrUrl={data.settings.qrUrl}
                qrImageUrl={data.settings.qrImageUrl}
                feePerPerson={data.settings.defaultFeePerPerson}
                onPreviewQr={(u, t) => onPreviewImage(u, t)}
              />

              <InstantSlipUploader
                folder="slips"
                value={uploadedUrl}
                onChange={(url) => {
                  setUploadedUrl(url);
                  if (!url) {
                    setSlipMeta(null);
                    setSlipAmount("");
                  }
                }}
                onSlipMeta={(meta) => {
                  setSlipMeta(meta);
                  if (meta.parsed && meta.amount !== null && meta.amount > 0) {
                    setSlipAmount(String(meta.amount));
                  }
                }}
                onPreview={(u) => onPreviewImage(u, `สลิปของ ${selectedAttendee.name}`)}
                disabled={saving}
                label="แตะเลือกรูปสลิป (ตรวจสอบรูปและยอดก่อนกดยืนยัน)"
                hint="เมื่ออัปโหลดเสร็จ กรุณาตรวจรูปสลิปและยอดเงินด้านล่างแล้วกดปุ่มยืนยัน"
              />

              {uploadedUrl && (
                <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/25">
                  {slipMeta?.parsed &&
                    slipMeta.amount !== null &&
                    slipMeta.amount > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                        <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                        <span>
                          อ่านยอดสลิปได้: <b>฿{slipMeta.amount.toLocaleString()}</b>
                        </span>
                        {slipMeta.refCode && (
                          <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-neutral-900 dark:text-neutral-300">
                            Ref: {slipMeta.refCode.slice(-8)}
                          </span>
                        )}
                      </div>
                    )}
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-slate-700 dark:text-neutral-300">
                      ยอดโอนจริงในสลิป (บาท)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={slipAmount}
                      onChange={(e) => setSlipAmount(e.target.value)}
                      placeholder={String(data.settings.defaultFeePerPerson || 30)}
                      className="h-8 w-28 rounded-lg border border-slate-300 bg-white px-2.5 text-right text-sm font-medium outline-none focus:border-emerald-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-neutral-400">
                    * หากโอนรวมกับเพื่อน/มาด้วยกัน สามารถใช้สลิปเดียวกันได้ ระบบจะไม่นับยอดซ้ำ
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Confirm Button */}
        {selectedAttendee && (
          <div className="border-t border-slate-100 bg-slate-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-950/60">
            <button
              type="button"
              disabled={saving || !uploadedUrl}
              onClick={() => void handleConfirmSlip()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 py-3 text-base font-medium text-white shadow-md transition hover:bg-emerald-900 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {saving ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  กำลังบันทึกยืนยัน...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-5 w-5" />
                  {uploadedUrl
                    ? `ยืนยันส่งสลิปของ ${selectedAttendee.name}`
                    : "กรุณาแนบรูปสลิปก่อนกดยืนยัน"}
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. SESSION DETAIL MODAL (รายละเอียดรอบที่ผ่านมา)
 * ============================================================================ */
interface SessionDetailModalProps {
  sessionId: number | null;
  onClose: () => void;
  onPreviewImage: (url: string, title?: string) => void;
}

interface SessionDetailResponse {
  session: {
    id: number;
    dateDisplay: string;
    dayName: string;
    startTime: string;
    endTime: string;
    location: string;
    book: string;
    bookLink: string;
    startPage: number | null;
    endPage: number | null;
    totalPages: number | null;
    income: number;
    expense: number;
    balance: number;
    legacyAttended: number;
  };
  attendees: Array<{
    id: string;
    name: string;
    nickname: string;
    attended: boolean;
    slipUrl: string;
  }>;
  incomes: Array<{ id: string; itemName: string; amount: number; slipUrl: string }>;
  expenses: Array<{ id: string; itemName: string; amount: number; slipUrl: string }>;
  prevBalance: number;
}

export function SessionDetailModal({
  sessionId,
  onClose,
  onPreviewImage,
}: SessionDetailModalProps) {
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<SessionDetailResponse | null>(null);

  useEffect(() => {
    if (!sessionId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch(`/api/sessions/${sessionId}`)
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled) setDetail(json);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  if (!sessionId) return null;

  const attended = detail?.attendees.filter((a) => a.attended) || [];
  const totalExp =
    detail?.expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0) ??
    detail?.session.expense ??
    0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-neutral-800">
          <h3 className="text-lg font-semibold text-emerald-950 dark:text-emerald-300">
            สรุปรายละเอียด ครั้งที่ {sessionId}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-500 dark:hover:bg-neutral-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {loading || !detail ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
            </div>
          ) : (
            <>
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-neutral-800 dark:bg-neutral-800/60">
                <p className="flex items-start gap-2 text-sm font-medium text-slate-800 dark:text-neutral-100">
                  <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  {detail.session.book}
                </p>
                <p className="flex items-center gap-2 text-xs text-slate-600 dark:text-neutral-400">
                  <Calendar className="h-3.5 w-3.5 text-emerald-600" />
                  {detail.session.dateDisplay} ({detail.session.dayName}) •{" "}
                  {detail.session.startTime || "?"} - {detail.session.endTime || "?"} น.
                </p>
                <p className="flex items-center gap-2 text-xs text-slate-600 dark:text-neutral-400">
                  <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                  {detail.session.location}
                </p>
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                  หน้าที่อ่าน: {detail.session.startPage ?? "-"} ถึง{" "}
                  {detail.session.endPage ?? "-"} (รวม {detail.session.totalPages ?? 0}{" "}
                  หน้า)
                </p>
              </div>

              {detail.session.bookLink && (
                <a
                  href={detail.session.bookLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500 py-2.5 text-sm font-medium text-amber-600 transition hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-500/10"
                >
                  <ExternalLink className="h-4 w-4" />
                  คลิกเพื่อเปิดไฟล์หนังสือ
                </a>
              )}

              {/* Attendees */}
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                <div className="mb-2 flex items-center justify-between border-b border-emerald-200/70 pb-1.5 dark:border-emerald-800/60">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-900 dark:text-emerald-300">
                    <Users className="h-3.5 w-3.5" />
                    ผู้เข้าร่วม
                  </span>
                  <span className="rounded-full bg-emerald-200 px-2 py-0.5 text-xs font-medium text-emerald-900 dark:bg-emerald-900 dark:text-emerald-200">
                    {attended.length || detail.session.legacyAttended || 0} คน
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {attended.length > 0 ? (
                    attended.map((a) => (
                      <span
                        key={a.id}
                        className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-800 dark:border-emerald-800 dark:bg-neutral-900 dark:text-emerald-300"
                      >
                        {a.name}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-slate-500">
                      {detail.session.legacyAttended > 0
                        ? `บันทึกจำนวนเข้าร่วม ${detail.session.legacyAttended} คน (ข้อมูลรอบยุคแรก)`
                        : "ไม่มีข้อมูลรายชื่อผู้เข้าร่วม"}
                    </span>
                  )}
                </div>
              </div>

              {/* Finance Summary */}
              <div className="rounded-xl border border-rose-200/80 bg-rose-50/50 p-4 dark:border-rose-900/60 dark:bg-rose-950/20">
                <div className="mb-2 flex items-center justify-between border-b border-rose-200/70 pb-1.5 dark:border-rose-900/50">
                  <span className="text-xs font-medium text-rose-800 dark:text-rose-300">
                    สรุปรายจ่าย
                  </span>
                  <span className="rounded-full bg-rose-200 px-2 py-0.5 text-xs font-medium text-rose-900 dark:bg-rose-900 dark:text-rose-200">
                    ฿{(totalExp || detail.session.expense || 0).toLocaleString()}
                  </span>
                </div>
                {detail.expenses.length > 0 ? (
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-neutral-300">
                    {detail.expenses.map((e) => (
                      <li
                        key={e.id}
                        className="flex items-center justify-between gap-2"
                      >
                        <span>
                          • {e.itemName}:{" "}
                          <b className="text-rose-600 dark:text-rose-400">
                            ฿{e.amount.toLocaleString()}
                          </b>
                        </span>
                        {e.slipUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              onPreviewImage(e.slipUrl, `ใบเสร็จ: ${e.itemName}`)
                            }
                            className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-700 shadow-sm hover:bg-emerald-50 dark:bg-neutral-800 dark:text-emerald-400"
                          >
                            <Receipt className="h-3 w-3" />
                            ดูสลิป
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-1 text-center text-xs text-slate-400">
                    {detail.session.expense > 0
                      ? `ยอดรายจ่ายรวม ฿${detail.session.expense.toLocaleString()} (ไม่มีรายการย่อย)`
                      : "- ไม่มีข้อมูลรายจ่ายที่ถูกบันทึก -"}
                  </p>
                )}

                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-rose-200/60 pt-2.5 text-center text-[11px] dark:border-rose-900/40">
                  <div>
                    <p className="text-slate-500">รายรับรอบนี้</p>
                    <p className="font-medium text-emerald-700 dark:text-emerald-400">
                      ฿{(detail.session.income || 0).toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">รายจ่ายรอบนี้</p>
                    <p className="font-medium text-rose-600 dark:text-rose-400">
                      ฿{(detail.session.expense || 0).toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">คงเหลือยกไป</p>
                    <p className="font-medium text-amber-700 dark:text-amber-400">
                      ฿{(detail.session.balance || 0).toLocaleString()}
                    </p>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
