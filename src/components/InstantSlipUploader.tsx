"use client";

import { useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Eye,
  Loader2,
  RefreshCw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toClientPreviewUrl } from "./ImageLightbox";
import type { SlipMeta } from "@/types/halaqah";

interface InstantSlipUploaderProps {
  folder?: "slips" | "finance" | "qr";
  value: string;
  onChange: (url: string) => void;
  /** Optional callback triggered immediately after upload completes (for 1-step instant save!) */
  onUploaded?: (url: string, meta?: SlipMeta | null) => void | Promise<void>;
  /** Optional callback receiving Gemini Vision parsed slip metadata */
  onSlipMeta?: (meta: SlipMeta) => void;
  onPreview?: (url: string) => void;
  label?: string;
  hint?: string;
  compact?: boolean;
  disabled?: boolean;
}

async function compressImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") {
    return file;
  }
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const MAX_DIM = 1280;
        let { width, height } = img;
        if (width <= MAX_DIM && height <= MAX_DIM && file.size < 450 * 1024) {
          resolve(file);
          return;
        }
        if (width > height && width > MAX_DIM) {
          height = Math.round((height * MAX_DIM) / width);
          width = MAX_DIM;
        } else if (height > MAX_DIM) {
          width = Math.round((width * MAX_DIM) / height);
          height = MAX_DIM;
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file);
              return;
            }
            const baseName = file.name.replace(/\.[^.]+$/, "") || "slip";
            resolve(new File([blob], `${baseName}.jpg`, { type: "image/jpeg" }));
          },
          "image/jpeg",
          0.84
        );
      };
      img.onerror = () => resolve(file);
      img.src = String(e.target?.result || "");
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
}

export function InstantSlipUploader({
  folder = "slips",
  value,
  onChange,
  onUploaded,
  onSlipMeta,
  onPreview,
  label = "แนบสลิปโอนเงิน (แนบแล้วอัปโหลดทันที)",
  hint = "แตะเลือกรูป ลากวาง หรือวางภาพ (Ctrl+V) — ระบบย่อและอัปโหลดให้อัตโนมัติ",
  compact = false,
  disabled = false,
}: InstantSlipUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [localPreview, setLocalPreview] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [dragOver, setDragOver] = useState(false);

  const previewUrl = localPreview || toClientPreviewUrl(value);

  async function processAndUpload(rawFile: File) {
    if (disabled || uploading) return;
    setError("");

    // Show instant local preview right away while uploading
    let tempUrl = "";
    if (rawFile.type.startsWith("image/")) {
      tempUrl = URL.createObjectURL(rawFile);
      setLocalPreview(tempUrl);
    }

    setUploading(true);
    try {
      const prepared = await compressImageIfNeeded(rawFile);
      const fd = new FormData();
      fd.append("file", prepared);
      fd.append("folder", folder);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok || !json.url) {
        throw new Error(json.error || "อัปโหลดไม่สำเร็จ");
      }

      const slipMeta = (json.slipMeta || null) as SlipMeta | null;
      onChange(json.url);
      if (slipMeta && onSlipMeta) {
        onSlipMeta(slipMeta);
      }
      if (onUploaded) {
        await onUploaded(json.url, slipMeta);
      }
    } catch (err) {
      setLocalPreview("");
      setError(err instanceof Error ? err.message : "อัปโหลดไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
      if (tempUrl) {
        setTimeout(() => URL.revokeObjectURL(tempUrl), 15000);
      }
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) void processAndUpload(file);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processAndUpload(file);
  }

  function handlePaste(e: React.ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith("image/")) {
        const f = items[i].getAsFile();
        if (f) {
          e.preventDefault();
          void processAndUpload(f);
          break;
        }
      }
    }
  }

  function handleClear() {
    setLocalPreview("");
    setError("");
    onChange("");
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="space-y-1.5" onPaste={handlePaste}>
      {label && (
        <label className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-neutral-300">
          <span>{label}</span>
          {value && !uploading && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              อัปโหลดแล้ว
            </span>
          )}
        </label>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        disabled={disabled || uploading}
        className="hidden"
      />

      {previewUrl ? (
        <div
          className={`relative overflow-hidden rounded-xl border-2 transition ${
            uploading
              ? "border-amber-400 bg-amber-50/30 dark:border-amber-600"
              : "border-emerald-300 bg-white dark:border-emerald-800 dark:bg-neutral-900"
          }`}
        >
          <div
            className={`relative flex w-full items-center justify-center bg-slate-100 dark:bg-neutral-950 ${
              compact ? "h-28" : "h-44"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt="ตัวอย่างสลิป"
              className={`h-full w-full object-contain transition ${
                uploading ? "opacity-50" : "opacity-100"
              }`}
            />
            {uploading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/35 text-white backdrop-blur-[1px]">
                <Loader2 className="h-7 w-7 animate-spin text-amber-300" />
                <span className="text-xs font-semibold">
                  {folder === "slips"
                    ? "กำลังอัปโหลดและอ่านยอดสลิป..."
                    : "กำลังอัปโหลดสลิป..."}
                </span>
              </div>
            )}
          </div>

          {!uploading && (
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-white px-2.5 py-2 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-center gap-1.5">
                {onPreview && value && (
                  <button
                    type="button"
                    onClick={() => onPreview(value)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    ดูรูปเต็ม
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={disabled}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  เปลี่ยนรูป
                </button>
              </div>
              <button
                type="button"
                onClick={handleClear}
                disabled={disabled}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                ลบ
              </button>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled || uploading}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={`flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 text-center transition ${
            compact ? "py-4" : "py-6"
          } ${
            dragOver
              ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40"
              : "border-emerald-300/80 bg-slate-50/80 hover:border-emerald-500 hover:bg-emerald-50/50 dark:border-neutral-700 dark:bg-neutral-900/70 dark:hover:border-emerald-600"
          } ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
        >
          {uploading ? (
            <>
              <Loader2 className="mb-1.5 h-7 w-7 animate-spin text-emerald-600" />
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {folder === "slips"
                  ? "กำลังย่อ อัปโหลด และอ่านยอดสลิป..."
                  : "กำลังย่อและอัปโหลดรูปภาพ..."}
              </p>
            </>
          ) : (
            <>
              <div className="mb-2 flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <UploadCloud className="h-6 w-6" />
                <Camera className="h-5 w-5 opacity-75" />
              </div>
              <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                แตะเพื่อแนบสลิป (อัปโหลดทันที)
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-neutral-400">
                {hint}
              </p>
            </>
          )}
        </button>
      )}

      {error && (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
}
