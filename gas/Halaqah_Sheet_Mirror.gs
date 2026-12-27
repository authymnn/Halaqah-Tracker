/**
 * ============================================================================
 * SLF Halaqah Tracker v2 — Optional Google Sheet Mirror Webhook
 * ============================================================================
 * หากต้องการให้ข้อมูลจากเว็บใหม่ (Vercel) สำรองลง Google Sheet เดิมอัตโนมัติ:
 * 1. เปิด Google Sheet "HLQ - ซะละฟี ฮลก อ่านหนังสือ" -> ส่วนขยาย -> Apps Script
 * 2. เพิ่มไฟล์ใหม่ชื่อ MirrorWebhook.gs แล้ววางโค้ดนี้
 * 3. กด Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone)
 * 4. นำ Web App URL และ MIRROR_SECRET ไปใส่ในหน้า Admin -> ตั้งค่าระบบ
 * ============================================================================
 */

const MIRROR_SPREADSHEET_ID = '1-LEpPNTFl1zsJGjG-NK6lZNX7c1XyMAf211JC7tV1bU';
const MIRROR_SECRET = 'hlq-mirror-2026';

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    if (MIRROR_SECRET && body.secret !== MIRROR_SECRET) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unauthorized' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    const ss = SpreadsheetApp.openById(MIRROR_SPREADSHEET_ID);
    const event = body.event;
    const p = body.payload || {};

    if (event === 'registration' && p.record) {
      const sh = ss.getSheetByName('Attendance');
      const r = p.record;
      const rows = sh.getDataRange().getValues();
      let foundRow = -1;
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]).trim() === String(r.sessionId) && String(rows[i][2]).trim() === String(r.memberId)) {
          foundRow = i + 1;
          break;
        }
      }
      if (foundRow !== -1) {
        sh.getRange(foundRow, 2).setValue(r.timestamp);
        if (r.slipUrl) sh.getRange(foundRow, 6).setValue(r.slipUrl);
      } else {
        sh.insertRowAfter(1);
        sh.getRange(2, 1, 1, 6).setValues([[r.sessionId, r.timestamp, "'" + r.memberId, r.nickname, r.attended ? '✔️' : '', r.slipUrl || '']]);
      }
    } else if (event === 'update_attendance' && p.record) {
      const sh = ss.getSheetByName('Attendance');
      const r = p.record;
      const rows = sh.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]).trim() === String(r.sessionId) && String(rows[i][2]).trim() === String(r.memberId)) {
          sh.getRange(i + 1, 5).setValue(r.attended ? '✔️' : '');
          if (r.slipUrl !== undefined) sh.getRange(i + 1, 6).setValue(r.slipUrl);
          break;
        }
      }
    } else if (event === 'new_member' && p.member) {
      const sh = ss.getSheetByName('Members');
      const m = p.member;
      sh.appendRow([m.id, m.name, m.nickname, m.facebook || '', '']);
    } else if (event === 'add_finance' && p.record) {
      const sh = ss.getSheetByName('Finance');
      const f = p.record;
      sh.insertRowAfter(1);
      sh.getRange(2, 1, 1, 6).setValues([[f.date, f.itemName, f.type, f.amount, f.sessionId, f.slipUrl || '']]);
    } else if ((event === 'create_session' || event === 'update_session' || event === 'wrapup_session') && p.session) {
      const sh = ss.getSheetByName('Sessions');
      const s = p.session;
      const rows = sh.getDataRange().getValues();
      let foundRow = -1;
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]).trim() === String(s.id)) {
          foundRow = i + 1;
          break;
        }
      }
      const vals = [
        s.id, s.date, s.startTime, s.endTime, s.location, s.book, s.bookLink || '',
        s.startPage ?? '', s.endPage ?? '', s.totalPages ?? '',
        '=COUNTIF(Attendance!A:A, INDIRECT("A"&ROW()))',
        '=COUNTIFS(Attendance!A:A, INDIRECT("A"&ROW()), Attendance!E:E, "✔️")',
        s.income || 0, s.expense || 0, s.balance || 0, Boolean(s.isWrappedUp)
      ];
      if (foundRow !== -1) {
        sh.getRange(foundRow, 1, 1, 16).setValues([vals]);
      } else {
        sh.insertRowAfter(1);
        sh.getRange(2, 1, 1, 16).setValues([vals]);
      }
    }

    return ContentService.createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
