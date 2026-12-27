import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { get as blobGet } from "@vercel/blob";
import { hasBlobToken } from "@/lib/store";

function inferContentType(p: string): string {
  const lower = p.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".pdf")) return "application/pdf";
  return "image/jpeg";
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const filePath = url.searchParams.get("path") || "";

  if (
    !filePath.startsWith("uploads/") ||
    filePath.includes("..") ||
    filePath.includes("\\")
  ) {
    return NextResponse.json({ error: "Invalid file path" }, { status: 400 });
  }

  try {
    if (hasBlobToken()) {
      const result = await blobGet(filePath, { access: "private" });
      if (!result || result.statusCode !== 200 || !result.stream) {
        return NextResponse.json({ error: "File not found" }, { status: 404 });
      }
      return new NextResponse(result.stream, {
        status: 200,
        headers: {
          "Content-Type": result.blob.contentType || inferContentType(filePath),
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    }

    const absPath = path.join(process.cwd(), "data", filePath);
    const data = await fs.readFile(absPath);
    return new NextResponse(data, {
      status: 200,
      headers: {
        "Content-Type": inferContentType(filePath),
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
