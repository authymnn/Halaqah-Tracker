"use client";

import { useState } from "react";
import { Check, Copy, Download, QrCode } from "lucide-react";

interface BankCardProps {
  bankName: string;
  accountName: string;
  accountNum: string;
  qrUrl: string;
  qrImageUrl: string;
  feePerPerson?: number;
  onPreviewQr?: (url: string, title: string) => void;
}

export function BankCard({
  bankName,
  accountName,
  accountNum,
  qrUrl,
  qrImageUrl,
  feePerPerson = 30,
  onPreviewQr,
}: BankCardProps) {
  const [copied, setCopied] = useState(false);

  if (!accountNum && !qrImageUrl) return null;

  async function handleCopy() {
    if (!accountNum) return;
    const clean = accountNum.replace(/[^0-9-]/g, "");
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(clean || accountNum);
      } else {
        const ta = document.createElement("textarea");
        ta.value = clean || accountNum;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  }

  return (
    <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
      <div className="flex items-center gap-3.5">
        {qrImageUrl ? (
          <div className="flex w-24 shrink-0 flex-col gap-1.5">
            <button
              type="button"
              onClick={() => onPreviewQr?.(qrUrl || qrImageUrl, "QR Code สำหรับโอนเงิน")}
              className="group relative h-24 w-24 overflow-hidden rounded-xl border border-emerald-200 bg-white p-1 shadow-sm transition hover:border-emerald-400 dark:border-neutral-700 dark:bg-neutral-900"
              title="แตะเพื่อขยาย QR"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrImageUrl}
                alt="QR Code โอนเงิน"
                className="h-full w-full rounded-lg object-contain"
              />
            </button>
            {qrUrl && (
              <a
                href={qrUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-100 px-2 py-1 text-[10px] font-semibold text-emerald-800 transition hover:bg-emerald-200 dark:bg-emerald-900/50 dark:text-emerald-300 dark:hover:bg-emerald-900/80"
              >
                <Download className="h-3 w-3" />
                บันทึก QR
              </a>
            )}
          </div>
        ) : (
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-dashed border-emerald-200 bg-white text-emerald-600 dark:border-neutral-700 dark:bg-neutral-900">
            <QrCode className="h-8 w-8 opacity-60" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
            บัญชีสำหรับโอนเงิน (คนละ {feePerPerson} บาท)
          </p>
          <p className="mt-0.5 truncate text-sm font-medium text-slate-900 dark:text-neutral-100">
            {bankName || "ธนาคาร"}
          </p>
          <p className="truncate text-xs text-slate-600 dark:text-neutral-400">
            {accountName}
          </p>
          {accountNum && (
            <div className="mt-2 flex items-center gap-1.5">
              <code className="flex-1 truncate rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-center text-sm font-medium tracking-wide text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
                {accountNum}
              </code>
              <button
                type="button"
                onClick={handleCopy}
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition ${
                  copied
                    ? "bg-emerald-500"
                    : "bg-emerald-700 hover:bg-emerald-800 active:scale-95"
                }`}
                title="คัดลอกเลขบัญชี"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    คัดลอกแล้ว
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    คัดลอก
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
