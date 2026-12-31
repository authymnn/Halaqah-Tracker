import type { HalaqahSession, HalaqahState } from "@/types/halaqah";
import {
  formatYYYYMMDDToDisplay,
  getBangkokTodayISO,
  getDayNameTH,
} from "@/lib/store";

function getTelegramConfig() {
  const token = process.env.TELEGRAM_BOT_TOKEN || "";
  const chatId = process.env.TELEGRAM_CHAT_ID || "";
  return { token, chatId, configured: Boolean(token && chatId) };
}

function escapeHtml(text: unknown): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getAppUrl(state: HalaqahState): string {
  return (
    state.settings.webAppUrl ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://authymnn.github.io/Halaqah-Tracker/"
  );
}

export async function sendTelegramMessage(
  text: string,
  state?: HalaqahState,
  force = false
): Promise<{ sent: boolean; error?: string }> {
  if (!force && state && state.settings.telegramEnabled === false) {
    return { sent: false, error: "Telegram disabled in settings" };
  }
  const { token, chatId, configured } = getTelegramConfig();
  if (!configured) {
    return { sent: false, error: "Telegram env vars not configured" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errText = await res.text();
      console.error("[telegram] HTTP error:", res.status, errText);
      return { sent: false, error: `HTTP ${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    console.error("[telegram] Fetch error:", err);
    return { sent: false, error: String(err) };
  } finally {
    clearTimeout(timer);
  }
}

export async function notifyRegistrationUpdate(
  state: HalaqahState,
  sessionId: number
): Promise<void> {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return;

  const attRows = state.attendance
    .filter((a) => a.sessionId === sessionId)
    .reverse(); // oldest first for numbered list
  const dateDisplay = formatYYYYMMDDToDisplay(session.date);
  const dayName = getDayNameTH(session.date);
  const timeStr =
    session.startTime && session.endTime
      ? `${session.startTime} - ${session.endTime} น.`
      : "ไม่ระบุ";
  const fee = Number(state.settings.defaultFeePerPerson) || 30;
  const appUrl = getAppUrl(state);

  let msg = `🕌 <b>อัปเดตรายชื่อฮาลาเกาะห์ ครั้งที่ ${session.id}</b>\n`;
  msg += `📅 วันที่: ${dateDisplay} (${escapeHtml(dayName)})\n`;
  msg += `⏰ เวลา: ${escapeHtml(timeStr)}\n`;
  msg += `📍 สถานที่: ${escapeHtml(session.location)}\n`;
  msg += `📖 หนังสือ: ${escapeHtml(session.book)}\n\n`;

  if (state.settings.accountNum) {
    msg += `💳 <b>บัญชีสำหรับโอนเงิน (คนละ ${fee} บาท):</b>\n`;
    msg += `${escapeHtml(state.settings.bankName)} (${escapeHtml(state.settings.accountName)})\n`;
    msg += `<code>${escapeHtml(state.settings.accountNum)}</code>\n\n`;
  }

  msg += `👉 <b>เข้าไปลงชื่อ/แนบสลิปได้ที่:</b> ${escapeHtml(appUrl)}\n\n`;
  msg += `👥 <b>ลงชื่อแล้วทั้งหมด ${attRows.length} คน</b>\n`;
  if (attRows.length > 0) {
    attRows.forEach((a, idx) => {
      msg += `${idx + 1}. ${escapeHtml(a.nickname)}${a.slipUrl ? " ✅" : ""}\n`;
    });
  } else {
    msg += `- ยังไม่มีผู้ลงชื่อ -\n`;
  }

  await sendTelegramMessage(msg, state);
}

export async function notifyNewSession(
  state: HalaqahState,
  session: HalaqahSession
): Promise<void> {
  const dateDisplay = formatYYYYMMDDToDisplay(session.date);
  const dayName = getDayNameTH(session.date);
  const appUrl = getAppUrl(state);

  let msg = `📢 <b>เปิดลงชื่อฮาลาเกาะห์ ครั้งที่ ${session.id} แล้ว!</b>\n`;
  msg += `📅 วันที่: ${dateDisplay}${dayName ? ` (${escapeHtml(dayName)})` : ""}\n`;
  msg += `⏰ เวลา: ${escapeHtml(session.startTime)} - ${escapeHtml(session.endTime)} น.\n`;
  msg += `📍 สถานที่: ${escapeHtml(session.location)}\n`;
  msg += `📖 หนังสือ: ${escapeHtml(session.book)}\n\n`;
  msg += `👉 เข้าไปลงชื่อได้ที่นี่เลยครับ:\n${escapeHtml(appUrl)}\n\n`;
  msg += `📝 <b>ขั้นตอนการลงชื่อ:</b>\n`;
  msg += `1. กดลิงก์ด้านบนเพื่อเข้าสู่ระบบ\n`;
  msg += `2. พิมพ์ค้นหาชื่อของตัวเอง (ชื่อเล่น หรือ Facebook)\n`;
  msg += `3. แนบรูปสลิปโอนเงิน (ระบบอัปโหลดให้อัตโนมัติทันที!)\n`;
  msg += `4. กดยืนยันการลงชื่อ เป็นอันเสร็จสิ้น!\n\n`;
  msg += `⚠️ <b>กรณีที่ยังไม่พร้อมโอนเงิน:</b> สามารถลงชื่อไว้ก่อนได้ครับ แล้วค่อยกลับมากดปุ่ม "แนบสลิปทันที" เพื่อยืนยันย้อนหลังได้เลย`;

  await sendTelegramMessage(msg, state);
}

export async function notifyWrapUp(
  state: HalaqahState,
  session: HalaqahSession,
  prevBalance: number,
  registeredCount: number,
  attendedCount: number
): Promise<void> {
  const dateDisplay = formatYYYYMMDDToDisplay(session.date);
  let msg = `🕌 <b>สรุปผลฮาลาเกาะห์ ครั้งที่ ${session.id}</b>\n`;
  msg += `📅 วันที่: ${dateDisplay}\n`;
  if (session.startTime) {
    msg += `⏰ เวลา: ${escapeHtml(session.startTime)} - ${escapeHtml(session.endTime)} น.\n`;
  }
  msg += `📍 สถานที่: ${escapeHtml(session.location)}\n`;
  msg += `📖 หนังสือ: ${escapeHtml(session.book)}\n`;
  msg += `🔖 หน้าที่อ่าน: ${session.startPage ?? "-"} ถึง ${session.endPage ?? "-"} (รวม ${session.totalPages ?? 0} หน้า)\n`;
  msg += `👥 ผู้เข้าร่วม: ${attendedCount} / ${registeredCount} คน\n\n`;

  msg += `🏦 ยอดยกมา: ฿${prevBalance.toLocaleString()}\n`;
  msg += `💰 รายรับรอบนี้: ฿${(Number(session.income) || 0).toLocaleString()}\n`;
  msg += `💸 รายจ่ายรอบนี้: ฿${(Number(session.expense) || 0).toLocaleString()}\n`;
  msg += `💳 คงเหลือสุทธิ (ยกไป): ฿${(Number(session.balance) || 0).toLocaleString()}`;

  await sendTelegramMessage(msg, state);
}

export async function runDailyReminderNotification(
  state: HalaqahState
): Promise<{ action: string; sent: boolean }> {
  const sorted = [...state.sessions].sort((a, b) => b.id - a.id);
  const latest = sorted[0];
  if (!latest || !latest.date) return { action: "none", sent: false };

  const todayISO = getBangkokTodayISO();
  const sDate = new Date(`${latest.date}T00:00:00Z`).getTime();
  const tDate = new Date(`${todayISO}T00:00:00Z`).getTime();
  const diffDays = Math.round((tDate - sDate) / (24 * 60 * 60 * 1000));
  const appUrl = getAppUrl(state);

  if (diffDays === 0 && !latest.isWrappedUp) {
    const att = state.attendance.filter((a) => a.sessionId === latest.id);
    const hasSlip = att.filter((a) => a.slipUrl).map((a) => escapeHtml(a.nickname));
    const noSlip = att.filter((a) => !a.slipUrl).map((a) => escapeHtml(a.nickname));

    let msg = `⏳ <b>แจ้งเตือนฮาลาเกาะห์วันนี้! (ครั้งที่ ${latest.id})</b>\n`;
    if (latest.startTime) {
      msg += `⏰ เวลาจัดกิจกรรม: ${escapeHtml(latest.startTime)} - ${escapeHtml(latest.endTime)} น.\n`;
    }
    msg += `ใครยังไม่ลงชื่อ หรือยังไม่ยืนยันสลิป รีบเข้าไปจัดการได้เลยนะครับ\n\n`;
    msg += `✅ <b>ยืนยันแล้ว (${hasSlip.length} คน):</b>\n${hasSlip.join(", ") || "-"}\n\n`;
    msg += `📝 <b>ลงชื่อแล้วแต่ยังไม่ส่งสลิป (${noSlip.length} คน):</b>\n${noSlip.join(", ") || "-"}\n\n`;
    msg += `👉 เข้าใช้งานระบบ:\n${escapeHtml(appUrl)}`;

    const res = await sendTelegramMessage(msg, state);
    return { action: "event_day", sent: res.sent };
  }

  if (diffDays === 1 && !latest.isWrappedUp) {
    let msg = `⚠️ <b>แจ้งเตือนแอดมิน: ยังไม่ได้สรุปผลฮาลาเกาะห์!</b>\n`;
    msg += `ฮาลาเกาะห์ครั้งที่ ${latest.id} ผ่านไปแล้ว 1 วัน อย่าลืมเข้าไปเช็คชื่อและกรอกหน้าจบอ่านเพื่อสรุปผลด้วยนะครับ\n\n`;
    msg += `👉 เข้าไปจัดการได้ที่:\n${escapeHtml(appUrl)}`;
    const res = await sendTelegramMessage(msg, state);
    return { action: "wrapup_reminder", sent: res.sent };
  }

  if (diffDays === 3) {
    let msg = `🔔 <b>แจ้งเตือนแอดมิน: เตรียมสร้างฮลก.รอบใหม่!</b>\n`;
    msg += `ฮาลาเกาะห์ครั้งที่ ${latest.id} ผ่านไป 3 วันแล้ว สามารถเข้าไปสร้างฮาลาเกาะห์ครั้งใหม่เพื่อเตรียมเปิดลงชื่อได้เลยครับ\n\n`;
    msg += `👉 สร้างรอบใหม่ได้ที่:\n${escapeHtml(appUrl)}`;
    const res = await sendTelegramMessage(msg, state);
    return { action: "create_next_reminder", sent: res.sent };
  }

  return { action: "no_trigger_today", sent: false };
}

export function resolveContinuePage(
  state: HalaqahState,
  session: HalaqahSession
): number | null {
  if (session.startPage !== null && session.startPage !== undefined) {
    return Number(session.startPage);
  }
  const sameBookPrev = [...state.sessions]
    .filter(
      (s) =>
        s.id < session.id &&
        s.book === session.book &&
        s.endPage !== null &&
        s.endPage !== undefined
    )
    .sort((a, b) => b.id - a.id)[0];
  if (sameBookPrev && sameBookPrev.endPage !== null) {
    return Number(sameBookPrev.endPage) + 1;
  }
  return null;
}

export async function runPreStartReminderNotification(
  state: HalaqahState,
  options?: { force?: boolean; windowMinutes?: number }
): Promise<{
  action: string;
  sent: boolean;
  sessionId?: number;
  diffMinutes?: number;
}> {
  const unwrapped = [...state.sessions]
    .filter((s) => !s.isWrappedUp)
    .sort((a, b) => a.id - b.id);
  const target = unwrapped[0];
  if (!target || !target.date || !target.startTime) {
    return { action: "no_upcoming_session", sent: false };
  }

  const sentIds = state.tenMinSentSessionIds || [];
  if (!options?.force && sentIds.includes(target.id)) {
    return { action: "already_sent", sent: false, sessionId: target.id };
  }

  // Parse session start time strictly in Asia/Bangkok (UTC+07:00)
  const timeMatch = String(target.startTime).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!timeMatch) {
    return { action: "invalid_start_time", sent: false, sessionId: target.id };
  }
  const hh = timeMatch[1].padStart(2, "0");
  const mm = timeMatch[2];
  const startUtcMs = Date.parse(`${target.date}T${hh}:${mm}:00+07:00`);
  if (isNaN(startUtcMs)) {
    return { action: "invalid_datetime", sent: false, sessionId: target.id };
  }

  const diffMinutes = Math.round((startUtcMs - Date.now()) / 60000);
  const maxWindow = options?.windowMinutes ?? 15;

  if (!options?.force && (diffMinutes < -5 || diffMinutes > maxWindow)) {
    return {
      action: "outside_window",
      sent: false,
      sessionId: target.id,
      diffMinutes,
    };
  }

  const nextStartPage = resolveContinuePage(state, target);
  const attCount = state.attendance.filter((a) => a.sessionId === target.id).length;
  const appUrl = getAppUrl(state);
  const leadText = options?.force
    ? `อีกประมาณ <b>10 นาที</b> จะเริ่มฮาลาเกาะห์แล้ว! <i>(ทดสอบแจ้งเตือน)</i>`
    : diffMinutes > 0
    ? `อีกประมาณ <b>${diffMinutes} นาที</b> จะเริ่มฮาลาเกาะห์แล้ว!`
    : `ได้เวลาเริ่มฮาลาเกาะห์แล้ว!`;

  let msg = `⏰ <b>${leadText} (ครั้งที่ ${target.id})</b>\n`;
  msg += `🕒 เวลา: ${escapeHtml(target.startTime)}${
    target.endTime ? ` - ${escapeHtml(target.endTime)}` : ""
  } น.\n`;
  msg += `📍 สถานที่: ${escapeHtml(target.location)}\n`;
  msg += `📖 หนังสือ: <b>${escapeHtml(target.book)}</b>\n`;
  if (nextStartPage !== null) {
    msg += `🔖 <b>อ่านต่อจากหน้า ${nextStartPage}</b>\n`;
  }
  if (target.bookLink) {
    msg += `📎 ไฟล์หนังสือ: <a href="${escapeHtml(target.bookLink)}">คลิกเพื่อเปิดไฟล์หนังสือ</a>\n`;
  }
  msg += `👥 ลงชื่อแล้ว: ${attCount} คน\n\n`;
  msg += `👉 ดูรายละเอียด / แนบสลิป: ${escapeHtml(appUrl)}`;

  const res = await sendTelegramMessage(msg, state);
  return {
    action: "pre_start_10min",
    sent: res.sent,
    sessionId: target.id,
    diffMinutes,
  };
}
