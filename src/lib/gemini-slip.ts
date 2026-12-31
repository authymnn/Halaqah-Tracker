import type { SlipMeta } from "@/types/halaqah";

const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.0-flash"];

const PROMPT = `You are a Thai bank transfer slip OCR assistant.
Extract transfer details from this image and respond with ONLY a valid JSON object (no markdown fences, no extra text):
{
  "isSlip": true or false,
  "amount": number or null (transfer amount in THB, e.g. 30, 60, 100.5),
  "refCode": string (transaction reference / trace number if visible, else ""),
  "senderName": string (sender name if visible, else ""),
  "transferTime": string (date/time shown on slip, else "")
}`;

function parseJsonResponse(raw: string): Partial<{
  isSlip: boolean;
  amount: number | string | null;
  refCode: string;
  senderName: string;
  transferTime: string;
}> | null {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function readSlipWithGemini(
  buffer: Buffer,
  mimeType: string
): Promise<SlipMeta> {
  const apiKey = process.env.GEMINI_API_KEY || "";
  if (!apiKey) {
    return {
      parsed: false,
      amount: null,
      refCode: "",
      senderName: "",
      transferTime: "",
      reason: "no_api_key",
    };
  }

  const base64 = buffer.toString("base64");

  for (const model of GEMINI_MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: PROMPT },
                  {
                    inline_data: {
                      mime_type: mimeType,
                      data: base64,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
            },
          }),
          signal: controller.signal,
        }
      );

      if (!res.ok) {
        if (res.status === 404) continue;
        console.warn("[gemini-slip] HTTP", res.status, model);
        return {
          parsed: false,
          amount: null,
          refCode: "",
          senderName: "",
          transferTime: "",
          reason: `http_${res.status}`,
        };
      }

      const data = await res.json();
      const text =
        data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const parsed = parseJsonResponse(text);
      if (!parsed) {
        return {
          parsed: false,
          amount: null,
          refCode: "",
          senderName: "",
          transferTime: "",
          reason: "invalid_json",
        };
      }

      const rawAmount = parsed.amount;
      const numAmount =
        rawAmount === null || rawAmount === undefined || rawAmount === ""
          ? null
          : Number(String(rawAmount).replace(/[^0-9.]/g, ""));
      const validAmount =
        numAmount !== null && !isNaN(numAmount) && numAmount > 0
          ? Math.round(numAmount * 100) / 100
          : null;

      return {
        parsed: Boolean(parsed.isSlip !== false && validAmount !== null),
        amount: validAmount,
        refCode: String(parsed.refCode || "").trim(),
        senderName: String(parsed.senderName || "").trim(),
        transferTime: String(parsed.transferTime || "").trim(),
      };
    } catch (err) {
      console.warn("[gemini-slip] Error on", model, err);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    parsed: false,
    amount: null,
    refCode: "",
    senderName: "",
    transferTime: "",
    reason: "failed",
  };
}
