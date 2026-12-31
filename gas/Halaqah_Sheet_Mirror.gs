/**
 * ============================================================================
 * SLF Halaqah Tracker v2 — Full Two-Way Mirror Webhook (Google Apps Script)
 * ============================================================================
 * รับข้อมูลอัตโนมัติจากเว็บ Next.js (Vercel Blob) มาสำรองลง Google Sheet เดิมทุกครั้งที่มีการเพิ่ม/แก้ไข/ลบ
 *
 * วิธีตั้งค่า:
 * 1. เปิด Google Sheet "HLQ - ซะละฟี ฮลก อ่านหนังสือ" -> ส่วนขยาย -> Apps Script
 * 2. สร้างไฟล์ใหม่ชื่อ MirrorWebhook.gs แล้ววางโค้ดนี้
 * 3. ตั้งค่า Script Property ชื่อ MIRROR_SECRET (ให้ตรงกับ GAS_SYNC_SECRET บน Vercel)
 *    หรือแทนค่าใน MIRROR_SECRET_FALLBACK ด้านล่าง (ห้ามอัปโหลด secret จริงขึ้น GitHub public!)
 * 4. Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone)
 * 5. นำ Web App URL ไปตั้งเป็น GAS_SYNC_WEBHOOK_URL บน Vercel
 * ============================================================================
 */

const MIRROR_SPREADSHEET_ID = '1-LEpPNTFl1zsJGjG-NK6lZNX7c1XyMAf211JC7tV1bU';
const MIRROR_SECRET_FALLBACK = 'SET_MIRROR_SECRET_IN_SCRIPT_PROPERTIES';

function getMirrorSecret_() {
  return PropertiesService.getScriptProperties().getProperty('MIRROR_SECRET') || MIRROR_SECRET_FALLBACK;
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var expected = getMirrorSecret_();
    if (!expected || expected === 'SET_MIRROR_SECRET_IN_SCRIPT_PROPERTIES' || body.secret !== expected) {
      return jsonOut_({ ok: false, error: 'Unauthorized' });
    }

    var ss = SpreadsheetApp.openById(MIRROR_SPREADSHEET_ID);
    var event = body.event;
    var p = body.payload || {};

    if (event === 'registration' && p.record) {
      var sh = ss.getSheetByName('Attendance');
      var r = p.record;
      var rows = sh.getDataRange().getValues();
      var foundRow = -1;
      for (var i = 1; i < rows.length; i++) {
        if (String(rows[i][0]).trim() === String(r.sessionId) && String(rows[i][2]).trim() === String(r.memberId)) {
          foundRow = i + 1;
          break;
        }
      }
      if (foundRow !== -1) {
        sh.getRange(foundRow, 2).setValue(r.timestamp);
        if (r.nickname) sh.getRange(foundRow, 4).setValue(r.nickname);
        if (typeof r.attended === 'boolean') sh.getRange(foundRow, 5).setValue(r.attended ? '✔️' : '');
        if (r.slipUrl) sh.getRange(foundRow, 6).setValue(r.slipUrl);
      } else {
        sh.insertRowAfter(1);
        sh.getRange(2, 1, 1, 6).setValues([[
          r.sessionId,
          r.timestamp,
          "'" + r.memberId,
          r.nickname || '',
          r.attended ? '✔️' : '',
          r.slipUrl || ''
        ]]);
        if (sh.getLastRow() >= 3) {
          sh.getRange(3, 1, 1, 6).copyTo(sh.getRange(2, 1, 1, 6), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
          sh.setRowHeight(2, sh.getRowHeight(3));
        }
      }
    } else if (event === 'update_attendance' && p.record) {
      var shUpd = ss.getSheetByName('Attendance');
      var ru = p.record;
      var rowsUpd = shUpd.getDataRange().getValues();
      for (var iu = 1; iu < rowsUpd.length; iu++) {
        if (String(rowsUpd[iu][0]).trim() === String(ru.sessionId) && String(rowsUpd[iu][2]).trim() === String(ru.memberId)) {
          if (typeof ru.attended === 'boolean') shUpd.getRange(iu + 1, 5).setValue(ru.attended ? '✔️' : '');
          if (ru.slipUrl !== undefined) shUpd.getRange(iu + 1, 6).setValue(ru.slipUrl || '');
          break;
        }
      }
    } else if (event === 'bulk_attendance' && Array.isArray(p.records)) {
      var shBulk = ss.getSheetByName('Attendance');
      var rowsBulk = shBulk.getDataRange().getValues();
      var mapBulk = {};
      for (var ib = 0; ib < p.records.length; ib++) {
        var rb = p.records[ib];
        mapBulk[String(rb.sessionId) + '|' + String(rb.memberId)] = rb;
      }
      for (var jb = 1; jb < rowsBulk.length; jb++) {
        var key = String(rowsBulk[jb][0]).trim() + '|' + String(rowsBulk[jb][2]).trim();
        if (mapBulk[key]) {
          shBulk.getRange(jb + 1, 5).setValue(mapBulk[key].attended ? '✔️' : '');
        }
      }
    } else if (event === 'delete_attendance' && p.sessionId && p.memberId) {
      var shDelA = ss.getSheetByName('Attendance');
      var rowsDelA = shDelA.getDataRange().getValues();
      for (var ida = rowsDelA.length - 1; ida >= 1; ida--) {
        if (String(rowsDelA[ida][0]).trim() === String(p.sessionId) && String(rowsDelA[ida][2]).trim() === String(p.memberId)) {
          shDelA.deleteRow(ida + 1);
        }
      }
    } else if (event === 'new_member' && p.member) {
      var shMem = ss.getSheetByName('Members');
      var m = p.member;
      var mRows = shMem.getDataRange().getValues();
      var existsMem = false;
      for (var im = 1; im < mRows.length; im++) {
        if (String(mRows[im][0]).trim() === String(m.id)) {
          existsMem = true;
          break;
        }
      }
      if (!existsMem) {
        shMem.appendRow([m.id, m.name || '', m.nickname || '', m.facebook || '', '']);
      }
    } else if (event === 'update_member' && p.member) {
      var shMemU = ss.getSheetByName('Members');
      var mu = p.member;
      var mRowsU = shMemU.getDataRange().getValues();
      for (var imu = 1; imu < mRowsU.length; imu++) {
        if (String(mRowsU[imu][0]).trim() === String(mu.id)) {
          shMemU.getRange(imu + 1, 2, 1, 3).setValues([[mu.name || '', mu.nickname || '', mu.facebook || '']]);
          break;
        }
      }
    } else if (event === 'delete_member' && p.memberId) {
      var shMemD = ss.getSheetByName('Members');
      var mRowsD = shMemD.getDataRange().getValues();
      for (var imd = mRowsD.length - 1; imd >= 1; imd--) {
        if (String(mRowsD[imd][0]).trim() === String(p.memberId)) {
          shMemD.deleteRow(imd + 1);
          break;
        }
      }
    } else if ((event === 'add_finance' || event === 'update_finance') && p.record) {
      var shFin = ss.getSheetByName('Finance');
      var f = p.record;
      var fRows = shFin.getDataRange().getValues();
      var foundFin = -1;
      for (var fi = 1; fi < fRows.length; fi++) {
        // Match by hidden record ID in col G (index 6) if present
        if (f.id && String(fRows[fi][6] || '').trim() === String(f.id)) {
          foundFin = fi + 1;
          break;
        }
      }
      var finVals = [[f.date || '', f.itemName || '', f.type || '', f.amount || 0, f.sessionId || '', f.slipUrl || '', f.id || '']];
      if (foundFin !== -1) {
        shFin.getRange(foundFin, 1, 1, 7).setValues(finVals);
      } else {
        shFin.insertRowAfter(1);
        shFin.getRange(2, 1, 1, 7).setValues(finVals);
        if (shFin.getLastRow() >= 3) {
          shFin.getRange(3, 1, 1, 6).copyTo(shFin.getRange(2, 1, 1, 6), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
          shFin.setRowHeight(2, shFin.getRowHeight(3));
        }
      }
    } else if (event === 'delete_finance' && p.recordId) {
      var shFinD = ss.getSheetByName('Finance');
      var fRowsD = shFinD.getDataRange().getValues();
      for (var fid = fRowsD.length - 1; fid >= 1; fid--) {
        if (String(fRowsD[fid][6] || '').trim() === String(p.recordId)) {
          shFinD.deleteRow(fid + 1);
          break;
        }
      }
    } else if ((event === 'create_session' || event === 'update_session' || event === 'wrapup_session') && p.session) {
      var shSes = ss.getSheetByName('Sessions');
      var s = p.session;
      var sRows = shSes.getDataRange().getValues();
      var foundSes = -1;
      for (var si = 1; si < sRows.length; si++) {
        if (String(sRows[si][0]).trim() === String(s.id)) {
          foundSes = si + 1;
          break;
        }
      }
      var sesVals = [[
        s.id,
        s.date || '',
        s.startTime || '',
        s.endTime || '',
        s.location || '',
        s.book || '',
        s.bookLink || '',
        s.startPage === null || s.startPage === undefined ? '' : s.startPage,
        s.endPage === null || s.endPage === undefined ? '' : s.endPage,
        s.totalPages === null || s.totalPages === undefined ? '' : s.totalPages,
        '=COUNTIF(Attendance!A:A, INDIRECT("A"&ROW()))',
        '=COUNTIFS(Attendance!A:A, INDIRECT("A"&ROW()), Attendance!E:E, "✔️")',
        s.income || 0,
        s.expense || 0,
        s.balance || 0,
        Boolean(s.isWrappedUp)
      ]];
      if (foundSes !== -1) {
        shSes.getRange(foundSes, 1, 1, 16).setValues(sesVals);
      } else {
        shSes.insertRowAfter(1);
        shSes.getRange(2, 1, 1, 16).setValues(sesVals);
        shSes.getRange(2, 16).insertCheckboxes();
        if (shSes.getLastRow() >= 3) {
          shSes.getRange(3, 1, 1, 16).copyTo(shSes.getRange(2, 1, 1, 16), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
          shSes.setRowHeight(2, shSes.getRowHeight(3));
        }
      }
    } else if (event === 'delete_session' && p.sessionId) {
      var shSesD = ss.getSheetByName('Sessions');
      var sRowsD = shSesD.getDataRange().getValues();
      for (var sid = sRowsD.length - 1; sid >= 1; sid--) {
        if (String(sRowsD[sid][0]).trim() === String(p.sessionId)) {
          shSesD.deleteRow(sid + 1);
          break;
        }
      }
    }

    SpreadsheetApp.flush();
    return jsonOut_({ ok: true, event: event });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}
