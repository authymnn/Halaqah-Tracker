"use client";

import { ExternalLink, X } from "lucide-react";

interface ImageLightboxProps {
  url: string | null;
  title?: string;
  originalUrl?: string;
  onClose: () => void;
}

export function toClientPreviewUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  const trimmed = rawUrl.trim();
  if (trimmed.includes("drive.google.com/file/d/")) {
    const match = trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (match?.[1]) {
      return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w1200`;
    }
  }
  return trimmed;
}

export function ImageLightbox({
  url,
  title,
  originalUrl,
  onClose,
}: ImageLightboxProps) {
  if (!url) return null;
  const previewSrc = toClientPreviewUrl(url);
  const rawHref = originalUrl || url;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-white/15 bg-white shadow-2xl dark:bg-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-neutral-800">
          <h4 className="truncate text-sm font-semibold text-slate-800 dark:text-neutral-100">
            {title || "ดูรูปภาพสลิป"}
          </h4>
          <div className="flex items-center gap-2">
            <a
              href={rawHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:border-neutral-700 dark:text-emerald-400 dark:hover:bg-neutral-800"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              เปิดเต็มจอ
            </a>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-500 dark:hover:bg-neutral-800"
              aria-label="ปิด"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-100 p-3 dark:bg-neutral-950">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewSrc}
            alt={title || "สลิปโอนเงิน"}
            className="max-h-[76vh] w-auto rounded-lg object-contain shadow-sm"
          />
        </div>
      </div>
    </div>
  );
}
