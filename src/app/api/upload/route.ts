import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { put as blobPut } from "@vercel/blob";
import { getAdminSession } from "@/lib/auth";
import { hasBlobToken } from "@/lib/store";
import { readSlipWithGemini } from "@/lib/gemini-slip";

const MAX_SIZE_BYTES = 8 * 1024 * 1024; // 8MB raw max (client also compresses)
const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
]);
const ALLOWED_FOLDERS = new Set(["slips", "finance", "qr"]);

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const folderRaw = String(formData.get("folder") || "slips")
      .toLowerCase()
      .replace(/[^a-z]/g, "");
    const folder = ALLOWED_FOLDERS.has(folderRaw) ? folderRaw : "slips";

    // Finance slips and QR code uploads require admin auth; member slips are public
    if (folder === "finance" || folder === "qr") {
      const admin = await getAdminSession();
      if (!admin) {
        return NextResponse.json(
          { error: "กรุณาเข้าสู่ระบบผู้ดูแลก่อนอัปโหลดไฟล์นี้" },
          { status: 401 }
        );
      }
    }

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "ไม่พบไฟล์ที่ต้องการอัปโหลด" },
        { status: 400 }
      );
    }

    const mime = file.type || "image/jpeg";
    if (!ALLOWED_TYPES.has(mime)) {
      return NextResponse.json(
        { error: "รองรับเฉพาะไฟล์รูปภาพ JPG, PNG, WEBP และ PDF เท่านั้น" },
        { status: 400 }
      );
    }

    if (file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { error: "ไฟล์มีขนาดใหญ่เกิน 8 MB กรุณาลองใหม่อีกครั้ง" },
        { status: 400 }
      );
    }

    const ext =
      mime === "image/png"
        ? "png"
        : mime === "image/webp"
        ? "webp"
        : mime === "image/gif"
        ? "gif"
        : mime === "application/pdf"
        ? "pdf"
        : "jpg";

    const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const pathname = `uploads/${folder}/${safeName}`;
    const buf = Buffer.from(await file.arrayBuffer());

    // Optional Gemini Vision slip amount/ref extraction (non-blocking fallback)
    const slipMetaPromise =
      folder === "slips" && mime.startsWith("image/")
        ? readSlipWithGemini(buf, mime)
        : Promise.resolve(null);

    if (hasBlobToken()) {
      const [blob, slipMeta] = await Promise.all([
        blobPut(pathname, buf, {
          access: "private",
          contentType: mime,
          addRandomSuffix: false,
        }),
        slipMetaPromise,
      ]);
      return NextResponse.json({
        success: true,
        pathname: blob.pathname,
        url: `/api/files?path=${encodeURIComponent(blob.pathname)}`,
        storage: "vercel-blob",
        slipMeta,
      });
    }

    const localDir = path.join(process.cwd(), "data", "uploads", folder);
    await fs.mkdir(localDir, { recursive: true });
    const [, slipMeta] = await Promise.all([
      fs.writeFile(path.join(localDir, safeName), buf),
      slipMetaPromise,
    ]);
    return NextResponse.json({
      success: true,
      pathname,
      url: `/api/files?path=${encodeURIComponent(pathname)}`,
      storage: "local-file",
      slipMeta,
    });
  } catch (err) {
    console.error("[api/upload]", err);
    return NextResponse.json(
      { error: "ไม่สามารถอัปโหลดไฟล์ได้ในขณะนี้ กรุณาลองใหม่" },
      { status: 500 }
    );
  }
}
