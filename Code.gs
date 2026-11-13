// ============================================================
// JURNAL HARIAN GENIUS HOMESCHOOLING
// Google Apps Script Backend API for Vite + React + Vercel
// Sink writer Google Sheets + anti duplikasi sessionKey
// ============================================================

const JOURNAL_SHEET_PREFIX = "Jurnal";
const MONTH_NAMES_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];
const SHEET_NAME_FASILITAS = "Interactive Flat Panel";
const SESSION_SUMMARY_SHEET_PREFIX = "Rekap Sesi";
// Isi lewat Apps Script → Project Settings → Script Properties.
// Key: SPREADSHEET_ID, Value: ID Google Spreadsheet tujuan.
const SPREADSHEET_ID = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');

const SESSION_COLORS = [
  { base: "#EFF6FF", header: "#DBEAFE" },
  { base: "#F0FDF4", header: "#DCFCE7" }
];

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function csvEscape_(value) {
  var text = value === null || value === undefined ? "" : String(value);
  if (Object.prototype.toString.call(value) === "[object Date]") {
    text = Utilities.formatDate(value, Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss");
  }
  if (/[",\n\r]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
  return text;
}

function csvResponse(text) {
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.CSV);
}

function exportRowsByKakak_(kakak) {
  if (!SPREADSHEET_ID) throw new Error('Script Property SPREADSHEET_ID belum diisi. Buka Apps Script → Project Settings → Script Properties.');
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var rows = [];
  var target = String(kakak || '').trim().toLowerCase();

  getJournalSheets_(ss, true).forEach(function(sheet) {
    var lastRow = sheet.getLastRow();
    if (lastRow <= 1) return;

    var lastCol = Math.min(sheet.getLastColumn(), 11);
    var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
    values.forEach(function(row) {
      var rowKakak = String(row[0] || '').trim().toLowerCase();
      if (rowKakak === target) rows.push(row);
    });
  });

  rows.sort(function(a, b) {
    var dateA = parseJournalDate_(a[1]);
    var dateB = parseJournalDate_(b[1]);
    return (dateB ? dateB.getTime() : 0) - (dateA ? dateA.getTime() : 0);
  });
  return rows;
}

function toIsoJournalDate_(value) {
  var date = parseJournalDate_(value);
  if (date) return Utilities.formatDate(date, Session.getScriptTimeZone(), "yyyy-MM-dd");
  return String(value || "");
}

function toIsoDateTime_(value) {
  var date = Object.prototype.toString.call(value) === "[object Date]" ? value : new Date(value);
  if (!isNaN(date.getTime())) return date.toISOString();
  return String(value || "");
}

function listJurnalSessionsByKakak_(kakak, limit) {
  var rows = exportRowsByKakak_(kakak);
  var groups = {};
  var order = [];

  rows.forEach(function(row) {
    var sessionKey = String(row[10] || [row[0], row[1], row[2], row[4]].join('|'));
    if (!groups[sessionKey]) {
      groups[sessionKey] = {
        sessionKey: sessionKey,
        kakakPengajar: row[0],
        tanggal: toIsoJournalDate_(row[1]),
        mataPelajaran: row[2],
        materiPelajaran: row[4],
        timestamp: toIsoDateTime_(row[9]),
        siswa: []
      };
      order.push(sessionKey);
    }

    var status = String(row[8] || 'Hadir');
    var hadir = status.toLowerCase() === 'hadir';
    groups[sessionKey].siswa.push({
      nama: row[3],
      status: status,
      hadir: hadir,
      keterangan: hadir ? '' : String(row[6] || ''),
      nilai: hadir ? row[5] : '',
      catatanAkademis: hadir ? String(row[6] || '') : '',
      catatanSikap: hadir ? String(row[7] || '') : ''
    });
  });

  var sessions = order.map(function(key) {
    var session = groups[key];
    session.siswaCount = session.siswa.length;
    session.hadirCount = session.siswa.filter(function(siswa) { return siswa.hadir; }).length;
    return session;
  });

  sessions.sort(function(a, b) {
    var dateDiff = (parseJournalDate_(b.tanggal) || new Date(0)).getTime() - (parseJournalDate_(a.tanggal) || new Date(0)).getTime();
    if (dateDiff) return dateDiff;
    return (new Date(b.timestamp).getTime() || 0) - (new Date(a.timestamp).getTime() || 0);
  });

  var safeLimit = Math.max(1, Math.min(Number(limit) || 20, 100));
  return sessions.slice(0, safeLimit);
}

function exportJurnalByKakak_(kakak) {
  var headers = [
    "Kakak Pengajar", "Tanggal", "Mata Pelajaran", "Nama Siswa", "Materi Pelajaran",
    "Nilai Harian", "Catatan Akademis", "Catatan Sikap", "Status Kehadiran", "Timestamp"
  ];
  var rows = [headers];
  exportRowsByKakak_(kakak).forEach(function(row) { rows.push(row.slice(0, 10)); });
  return rows.map(function(row) { return row.map(csvEscape_).join(','); }).join('\n');
}

function htmlEscape_(value) {
  var text = value === null || value === undefined ? "" : String(value);
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatDateOnly_(value) {
  if (Object.prototype.toString.call(value) === "[object Date]") {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), "dd MMM yyyy");
  }
  return String(value || "");
}

function formatDateTime_(value) {
  if (Object.prototype.toString.call(value) === "[object Date]") {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), "dd MMM yyyy HH:mm");
  }
  return String(value || "");
}

function buildReadableReportHtml_(kakak) {
  var rows = exportRowsByKakak_(kakak);
  var groups = {};
  var order = [];
  var totalHadir = 0;
  var totalTidakHadir = 0;
  var nilaiTotal = 0;
  var nilaiCount = 0;

  rows.forEach(function(row) {
    var key = String(row[10] || [row[0], row[1], row[2], row[4]].join('|'));
    if (!groups[key]) {
      groups[key] = {
        kakak: row[0],
        tanggal: row[1],
        mapel: row[2],
        materi: row[4],
        timestamp: row[9],
        siswa: []
      };
      order.push(key);
    }

    var status = String(row[8] || "");
    var nilai = row[5];
    if (status.toLowerCase() === "hadir") totalHadir += 1; else totalTidakHadir += 1;
    if (nilai !== "" && nilai !== null && nilai !== undefined && !isNaN(parseFloat(nilai))) {
      nilaiTotal += parseFloat(nilai);
      nilaiCount += 1;
    }

    groups[key].siswa.push({
      nama: row[3],
      nilai: row[5],
      akademis: row[6],
      sikap: row[7],
      status: row[8]
    });
  });

  var avg = nilaiCount ? Math.round((nilaiTotal / nilaiCount) * 10) / 10 : "-";
  var now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd MMM yyyy HH:mm");

  var html = '';
  html += '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">';
  html += '<title>Jurnal ' + htmlEscape_(kakak) + '</title>';
  html += '<style>';
  html += 'body{margin:0;background:#f8fafc;color:#0f172a;font-family:Arial,Helvetica,sans-serif;line-height:1.45}';
  html += '.page{max-width:980px;margin:0 auto;padding:28px 16px 48px}.hero{background:#fff;border:1px solid #e2e8f0;border-radius:22px;padding:22px;box-shadow:0 14px 35px rgba(15,23,42,.08);margin-bottom:18px}';
  html += '.brand{font-size:13px;font-weight:800;color:#2563eb;letter-spacing:.04em;text-transform:uppercase}.title{font-size:28px;font-weight:900;margin:4px 0 3px}.muted{color:#64748b;font-size:13px}.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}.btn{border:0;border-radius:999px;padding:10px 14px;font-weight:800;cursor:pointer;text-decoration:none;display:inline-block}.btn.primary{background:#2563eb;color:#fff}.btn.ghost{background:#e2e8f0;color:#0f172a}';
  html += '.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:14px 0 18px}.stat{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:14px}.stat b{display:block;font-size:24px}.stat span{font-size:12px;color:#64748b;font-weight:700}';
  html += '.session{background:#fff;border:1px solid #e2e8f0;border-radius:20px;margin:16px 0;overflow:hidden;box-shadow:0 10px 24px rgba(15,23,42,.05)}.session-head{padding:16px 18px;background:#eff6ff;border-bottom:1px solid #dbeafe}.session-title{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}.session-title h2{font-size:18px;margin:0}.chips{display:flex;gap:8px;flex-wrap:wrap;margin-top:9px}.chip{background:#fff;border:1px solid #bfdbfe;border-radius:999px;padding:5px 9px;font-size:12px;font-weight:800;color:#1d4ed8}.materi{margin-top:10px;color:#334155}';
  html += 'table{width:100%;border-collapse:collapse}th{text-align:left;font-size:12px;color:#475569;background:#f8fafc;padding:10px;border-bottom:1px solid #e2e8f0}td{vertical-align:top;padding:12px 10px;border-bottom:1px solid #e2e8f0;font-size:13px}.nama{font-weight:900}.nilai{font-weight:900;text-align:center}.status{display:inline-block;border-radius:999px;padding:4px 8px;font-size:12px;font-weight:900}.hadir{background:#dcfce7;color:#166534}.sakit{background:#fef3c7;color:#92400e}.izin{background:#e0e7ff;color:#3730a3}.alpa{background:#fee2e2;color:#991b1b}.note{color:#334155}.empty{background:#fff;border:1px dashed #cbd5e1;border-radius:20px;padding:28px;text-align:center;color:#64748b}';
  html += '@media(max-width:760px){.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.page{padding:16px 10px 36px}.title{font-size:23px}table,thead,tbody,tr,th,td{display:block}thead{display:none}tr{padding:10px;border-bottom:1px solid #e2e8f0}td{border:0;padding:5px 10px}td:before{content:attr(data-label);display:block;font-size:11px;color:#64748b;font-weight:800;text-transform:uppercase}.nilai{text-align:left}}';
  html += '@media print{body{background:#fff}.page{max-width:none;padding:0}.hero,.session{box-shadow:none}.actions{display:none}.session{page-break-inside:avoid}}';
  html += '</style></head><body><main class="page">';

  html += '<section class="hero"><div class="brand">Genius Homeschooling</div><div class="title">Jurnal Pengajar</div>';
  html += '<div class="muted">Kakak pengajar: <b>' + htmlEscape_(kakak) + '</b> · Dibuat: ' + htmlEscape_(now) + '</div>';
  var csvUrl = '?action=export&format=csv&kakak=' + encodeURIComponent(kakak);
  html += '<div class="actions"><button class="btn primary" onclick="window.print()">Print / Simpan PDF</button><a class="btn ghost" href="' + htmlEscape_(csvUrl) + '">Unduh CSV</a></div></section>';

  html += '<section class="stats">';
  html += '<div class="stat"><b>' + order.length + '</b><span>Total sesi</span></div>';
  html += '<div class="stat"><b>' + rows.length + '</b><span>Total catatan siswa</span></div>';
  html += '<div class="stat"><b>' + totalHadir + '</b><span>Hadir</span></div>';
  html += '<div class="stat"><b>' + htmlEscape_(avg) + '</b><span>Rata-rata nilai</span></div>';
  html += '</section>';

  if (!rows.length) {
    html += '<div class="empty"><h2>Belum ada jurnal</h2><p>Belum ditemukan jurnal untuk kakak pengajar ini.</p></div>';
  }

  order.forEach(function(key, idx) {
    var g = groups[key];
    html += '<section class="session"><div class="session-head"><div class="session-title"><h2>' + htmlEscape_(g.mapel) + '</h2><div class="muted">Sesi #' + (idx + 1) + '</div></div>';
    html += '<div class="chips"><span class="chip">' + htmlEscape_(formatDateOnly_(g.tanggal)) + '</span><span class="chip">' + g.siswa.length + ' siswa</span><span class="chip">Input: ' + htmlEscape_(formatDateTime_(g.timestamp)) + '</span></div>';
    html += '<div class="materi"><b>Materi:</b> ' + htmlEscape_(g.materi) + '</div></div>';
    html += '<table><thead><tr><th style="width:18%">Siswa</th><th style="width:10%">Status</th><th style="width:8%">Nilai</th><th>Catatan Akademis</th><th>Catatan Sikap</th></tr></thead><tbody>';
    g.siswa.forEach(function(s) {
      var status = String(s.status || '').toLowerCase();
      var cls = status === 'hadir' ? 'hadir' : status === 'sakit' ? 'sakit' : status === 'izin' ? 'izin' : 'alpa';
      html += '<tr>';
      html += '<td data-label="Siswa" class="nama">' + htmlEscape_(s.nama) + '</td>';
      html += '<td data-label="Status"><span class="status ' + cls + '">' + htmlEscape_(s.status || '-') + '</span></td>';
      html += '<td data-label="Nilai" class="nilai">' + htmlEscape_(s.nilai || '-') + '</td>';
      html += '<td data-label="Catatan Akademis" class="note">' + htmlEscape_(s.akademis || '-') + '</td>';
      html += '<td data-label="Catatan Sikap" class="note">' + htmlEscape_(s.sikap || '-') + '</td>';
      html += '</tr>';
    });
    html += '</tbody></table></section>';
  });

  html += '</main></body></html>';
  return html;
}

function htmlResponse_(text) {
  return HtmlService.createHtmlOutput(text)
    .setTitle('Jurnal Pengajar')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doGet(e) {
  var action = e && e.parameter && e.parameter.action;
  if (action === "sessions") {
    var sessionKakak = e.parameter.kakak || "";
    if (!sessionKakak) return jsonResponse({ success: false, message: "Parameter kakak wajib diisi." });
    return jsonResponse({
      success: true,
      sessions: listJurnalSessionsByKakak_(sessionKakak, e.parameter.limit)
    });
  }
  if (action === "export") {
    var kakak = e.parameter.kakak || "";
    var format = String(e.parameter.format || "csv").toLowerCase();
    if (!kakak) return jsonResponse({ success: false, message: "Parameter kakak wajib diisi." });
    if (format === "html" || format === "report") return htmlResponse_(buildReadableReportHtml_(kakak));
    return csvResponse(exportJurnalByKakak_(kakak));
  }
  return jsonResponse({ success: false, message: "Not found." });
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    var payload = JSON.parse(raw);
    if (payload.recordType === "fasilitas") {
      return jsonResponse(submitFasilitas(payload));
    }
    return jsonResponse(submitJurnal(payload));
  } catch (err) {
    return jsonResponse({ success: false, message: "Invalid request: " + err.toString() });
  }
}

function parseJournalDate_(value) {
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) {
    return value;
  }

  var text = String(value || '').trim();
  var iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) {
    var isoDate = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    if (!isNaN(isoDate.getTime())) return isoDate;
  }

  var parsed = new Date(text);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function normalizeSheetName_(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function journalSheetCandidates_(dateValue) {
  var date = parseJournalDate_(dateValue) || new Date();
  var monthNumber = date.getMonth() + 1;
  var monthPadded = ('0' + monthNumber).slice(-2);
  var monthName = MONTH_NAMES_ID[date.getMonth()];
  var year = date.getFullYear();

  return [
    JOURNAL_SHEET_PREFIX + ' ' + monthName + ' ' + year,
    JOURNAL_SHEET_PREFIX + ' - ' + monthName + ' ' + year,
    JOURNAL_SHEET_PREFIX + ' ' + monthName,
    JOURNAL_SHEET_PREFIX + ' ' + monthPadded + '-' + year,
    JOURNAL_SHEET_PREFIX + ' ' + monthPadded + ' ' + year,
    monthName + ' ' + year
  ];
}

function findMonthlyJournalSheet_(ss, dateValue) {
  var date = parseJournalDate_(dateValue) || new Date();
  var year = String(date.getFullYear());
  var monthName = MONTH_NAMES_ID[date.getMonth()].toLowerCase();
  var monthPadded = ('0' + (date.getMonth() + 1)).slice(-2);
  var candidates = journalSheetCandidates_(date);

  for (var i = 0; i < candidates.length; i++) {
    var exact = ss.getSheetByName(candidates[i]);
    if (exact) return exact;
  }

  var sheets = ss.getSheets();
  var best = null;
  var bestScore = -1;

  sheets.forEach(function(sheet) {
    var normalized = normalizeSheetName_(sheet.getName());
    if (normalized.indexOf('jurnal') === -1) return;

    var containsMonthName = normalized.indexOf(monthName) !== -1;
    var containsNumericMonth = new RegExp('(^| )' + monthPadded + '( |$)').test(normalized);
    if (!containsMonthName && !containsNumericMonth) return;

    var years = normalized.match(/(?:19|20)\d{2}/g) || [];
    if (years.length && years.indexOf(year) === -1) return;

    var score = 1;
    if (normalized.indexOf(year) !== -1) score += 4;
    if (containsMonthName) score += 2;
    if (normalized.indexOf('jurnal ' + monthName) === 0) score += 2;
    if (score > bestScore) {
      best = sheet;
      bestScore = score;
    }
  });

  return best;
}

function hasJournalHeader_(sheet) {
  if (sheet.getLastColumn() < 4 || sheet.getLastRow() < 1) return false;
  var headers = sheet.getRange(1, 1, 1, 4).getValues()[0];
  return headers[0] === 'Kakak Pengajar' &&
    headers[1] === 'Tanggal' &&
    headers[2] === 'Mata Pelajaran' &&
    headers[3] === 'Nama Siswa';
}

function getJournalSheets_(ss, includeLegacy) {
  return ss.getSheets().filter(function(sheet) {
    var normalized = normalizeSheetName_(sheet.getName());
    if (normalized === 'jurnal') return Boolean(includeLegacy);
    if (normalized.indexOf('jurnal ') === 0) return true;
    // Mendukung tab bulanan yang hanya dinamai, misalnya "Juli 2026",
    // selama struktur header-nya memang merupakan tabel jurnal.
    return hasJournalHeader_(sheet);
  });
}

function getOrCreateSheetInSpreadsheet_(ss, dateValue) {
  var date = parseJournalDate_(dateValue) || new Date();
  var sheet = findMonthlyJournalSheet_(ss, date);

  // Jangan pernah membuat atau menulis kembali ke tab lama bernama tepat "Jurnal".
  // Bila tab bulanan belum tersedia, gunakan format baku: Jurnal <Bulan> <Tahun>.
  if (!sheet) {
    var monthlyName = journalSheetCandidates_(date)[0];
    sheet = ss.insertSheet(monthlyName);
    setupHeader(sheet);
  } else {
    ensureHeader(sheet);
  }
  return sheet;
}

function getOrCreateSheet_(dateValue) {
  if (!SPREADSHEET_ID) throw new Error('Script Property SPREADSHEET_ID belum diisi. Buka Apps Script → Project Settings → Script Properties.');
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  return getOrCreateSheetInSpreadsheet_(ss, dateValue);
}

function buildSessionKey_(payload) {
  if (payload.sessionKey) return String(payload.sessionKey);
  return [payload.kakakPengajar, payload.tanggal, payload.mataPelajaran, payload.materiPelajaran]
    .map(function(v) { return String(v || '').trim().toLowerCase().replace(/\s+/g, ' '); })
    .join('|');
}

function ensureHeader(sheet) {
  var headers = [
    "Kakak Pengajar", "Tanggal", "Mata Pelajaran", "Nama Siswa", "Materi Pelajaran",
    "Nilai Harian", "Catatan Akademis", "Catatan Sikap", "Status Kehadiran", "Timestamp", "Session Key", "Sesi"
  ];

  if (sheet.getLastRow() === 0) {
    setupHeader(sheet);
    return;
  }

  var existing = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), headers.length)).getValues()[0];
  var needsReset = existing[0] !== headers[0] || existing[10] !== "Session Key" || existing[11] !== "Sesi";
  if (needsReset) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setBackground("#1e293b").setFontColor("#ffffff").setFontWeight("bold").setFontSize(11).setVerticalAlignment("middle");
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(11, 180);
    sheet.setColumnWidth(12, 65);
  }

  setupFilteredSessionCounter_(sheet);

  // Session Key tetap diperlukan untuk anti-duplikasi dan pengelompokan sesi,
  // tetapi disembunyikan agar tidak mengganggu tampilan data utama.
  sheet.hideColumns(11, 2);
}

function hasExistingSession(sheet, sessionKey, payload) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return false;

  var key = String(sessionKey || '').trim();
  if (key) {
    var keys = sheet.getRange(2, 11, lastRow - 1, 1).getValues();
    for (var i = 0; i < keys.length; i++) {
      if (String(keys[i][0]).trim() === key) return true;
    }
  }

  return false;
}

function countExistingSessions(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return 0;
  var data = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
  var seen = {};
  data.forEach(function(row) {
    var key = String(row[0]).trim() + "|" + String(row[1]).trim() + "|" + String(row[2]).trim();
    if (key !== "||") seen[key] = true;
  });
  return Object.keys(seen).length;
}

function validateJournalPayload_(payload) {
  var tanggal = payload.tanggal;
  var kakak = payload.kakakPengajar;
  var mapel = payload.mataPelajaran;
  var materi = payload.materiPelajaran;
  var siswaList = payload.siswa || [];
  if (!kakak || !tanggal || !mapel || !materi) throw new Error('Data sesi belum lengkap.');
  if (!siswaList.length) throw new Error('Tidak ada siswa.');
  return siswaList;
}

function buildJournalRows_(payload, timestamp, sessionKey) {
  return (payload.siswa || []).map(function(siswa) {
    return [
      payload.kakakPengajar,
      payload.tanggal,
      payload.mataPelajaran,
      siswa.nama,
      payload.materiPelajaran,
      siswa.hadir ? (siswa.nilai || '') : '',
      siswa.hadir ? (siswa.catatanAkademis || 'Hari ini mampu mengikuti pelajaran dengan baik, paham materi yang diajarkan.') : (siswa.keterangan || (siswa.status === 'Sakit' ? 'Sakit' : siswa.status === 'Izin' ? 'Izin' : 'Tanpa keterangan')),
      siswa.hadir ? (siswa.catatanSikap || 'Berperilaku sopan dan aktif bertanya.') : '',
      siswa.status,
      timestamp,
      sessionKey,
      ''
    ];
  });
}

function appendJournalRows_(sheet, payload, sessionKey, timestamp) {
  var rows = buildJournalRows_(payload, timestamp || new Date(), sessionKey);
  var startRow = sheet.getLastRow() + 1;
  sheet.getRange(startRow, 1, rows.length, 12).setValues(rows);

  // Pemformatan dilakukan setelah seluruh data selesai ditulis dan diurutkan.
  // Ini mencegah format bawaan/warisan Google Sheets menampilkan kembali
  // nama pengajar pada baris lanjutan sesi.
  return rows.length;
}

function findSessionLocations_(ss, sessionKey) {
  var key = String(sessionKey || '').trim();
  var locations = [];
  if (!key) return locations;

  getJournalSheets_(ss, true).forEach(function(sheet) {
    var lastRow = sheet.getLastRow();
    if (lastRow <= 1 || sheet.getLastColumn() < 11) return;
    var keys = sheet.getRange(2, 11, lastRow - 1, 1).getValues();
    var rows = [];
    for (var i = 0; i < keys.length; i++) {
      if (String(keys[i][0] || '').trim() === key) rows.push(i + 2);
    }
    if (rows.length) locations.push({ sheet: sheet, rows: rows });
  });
  return locations;
}

function deleteRowsDescending_(sheet, rowNumbers) {
  var rows = rowNumbers.slice().sort(function(a, b) { return b - a; });
  rows.forEach(function(rowNumber) { sheet.deleteRow(rowNumber); });
}

function journalDateSortValue_(value) {
  var date = parseJournalDate_(value);
  return date ? date.getTime() : Number.MAX_SAFE_INTEGER;
}

function journalTimestampSortValue_(value) {
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) return value.getTime();
  var date = new Date(value);
  return isNaN(date.getTime()) ? 0 : date.getTime();
}

function restyleJournalSheet_(sheet, rows) {
  if (!rows.length) return;
  var start = 0;
  var groupIndex = 0;
  while (start < rows.length) {
    var key = String(rows[start][10] || [rows[start][0], rows[start][1], rows[start][2], rows[start][4]].join('|'));
    var end = start + 1;
    while (end < rows.length) {
      var nextKey = String(rows[end][10] || [rows[end][0], rows[end][1], rows[end][2], rows[end][4]].join('|'));
      if (nextKey !== key) break;
      end += 1;
    }
    var siswaData = rows.slice(start, end).map(function(row) {
      var status = String(row[8] || 'Hadir');
      return { hadir: status === 'Hadir', status: status, nilai: row[5] };
    });
    applyAutoStyling(sheet, start + 2, end - start, siswaData, SESSION_COLORS[groupIndex % SESSION_COLORS.length]);
    start = end;
    groupIndex += 1;
  }
}

function sessionIdentityFromRow_(row) {
  return String(row[10] || [row[0], row[1], row[2], row[4]].join('|')).trim();
}

function applyTeacherSessionVisibility_(sheet, rows) {
  if (!rows || !rows.length) return;

  // Pastikan seluruh operasi setValues dan pewarnaan baris sudah benar-benar
  // diterapkan sebelum warna font kolom pengajar ditentukan.
  SpreadsheetApp.flush();
  Utilities.sleep(100);

  var teacherRange = sheet.getRange(2, 1, rows.length, 1);
  var backgrounds = teacherRange.getBackgrounds();
  var fontColors = [];
  var seenSessions = {};

  rows.forEach(function(row, index) {
    var sessionKey = sessionIdentityFromRow_(row);
    var isFirstRowOfSession = !seenSessions[sessionKey];
    seenSessions[sessionKey] = true;

    // Baris pertama sesi tetap terlihat. Pada semua kemunculan berikutnya,
    // warna font mengikuti latar aktual sel A, sehingga tetap tersembunyi
    // meskipun Google Sheets mengubah atau mewariskan format baris baru.
    fontColors.push([
      isFirstRowOfSession ? '#0F172A' : (backgrounds[index][0] || '#FFFFFF')
    ]);
  });

  teacherRange.setFontColors(fontColors);
  SpreadsheetApp.flush();
}

function sortJournalSheet_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    setupFilteredSessionCounter_(sheet);
    return;
  }

  var rowCount = lastRow - 1;
  var range = sheet.getRange(2, 1, rowCount, 12);
  var rows = range.getValues();

  if (rows.length > 1) {
    rows.sort(function(a, b) {
      var dateDiff = journalDateSortValue_(a[1]) - journalDateSortValue_(b[1]);
      if (dateDiff) return dateDiff;
      var timestampDiff = journalTimestampSortValue_(a[9]) - journalTimestampSortValue_(b[9]);
      if (timestampDiff) return timestampDiff;
      var keyDiff = sessionIdentityFromRow_(a).localeCompare(sessionIdentityFromRow_(b));
      if (keyDiff) return keyDiff;
      return String(a[3] || '').localeCompare(String(b[3] || ''));
    });
  }

  // Kolom Sesi bernilai 1 hanya pada baris pertama setiap Session Key.
  // Baris berikutnya dalam sesi yang sama dikosongkan. SUBTOTAL pada kolom
  // ini akan menghitung jumlah sesi, bukan jumlah catatan siswa.
  var seenSessions = {};
  rows.forEach(function(row) {
    var sessionKey = sessionIdentityFromRow_(row);
    row[11] = seenSessions[sessionKey] ? '' : 1;
    seenSessions[sessionKey] = true;
  });
  range.setValues(rows);

  restyleJournalSheet_(sheet, rows);

  // Wajib menjadi langkah terakhir agar input baru tidak mengembalikan
  // nama pengajar pada baris kedua dan seterusnya.
  applyTeacherSessionVisibility_(sheet, rows);
  setupFilteredSessionCounter_(sheet);
  sheet.hideColumns(11, 2);
}

function updateJurnal_(ss, payload, sessionKey) {
  var locations = findSessionLocations_(ss, payload.originalSessionKey || sessionKey);
  if (!locations.length) {
    return { success: false, code: 'NOT_FOUND', message: 'Jurnal yang akan diedit tidak ditemukan. Muat ulang riwayat lalu coba lagi.' };
  }

  var targetSheet = getOrCreateSheetInSpreadsheet_(ss, payload.tanggal);
  var originalSessionKey = String(payload.originalSessionKey || sessionKey);
  if (String(sessionKey) !== originalSessionKey && hasExistingSession(targetSheet, sessionKey, payload)) {
    return { success: false, code: 'DUPLICATE', message: 'Perubahan menghasilkan identitas yang sama dengan jurnal lain. Ubah tanggal, mata pelajaran, atau materi.' };
  }
  var timestamp = new Date();

  // Tulis versi baru terlebih dahulu agar data lama tidak hilang jika proses penulisan gagal.
  var count = appendJournalRows_(targetSheet, payload, sessionKey, timestamp);
  locations.forEach(function(location) {
    deleteRowsDescending_(location.sheet, location.rows);
  });

  var affected = {};
  affected[targetSheet.getSheetId()] = targetSheet;
  locations.forEach(function(location) { affected[location.sheet.getSheetId()] = location.sheet; });
  Object.keys(affected).forEach(function(id) { sortJournalSheet_(affected[id]); });
  try { refreshMonthlySessionSummaries_(ss); } catch (summaryError) { Logger.log('Gagal memperbarui Rekap Sesi bulanan: ' + summaryError); }

  return {
    success: true,
    updated: true,
    message: 'Jurnal berhasil diperbarui!',
    rows: count,
    sessionKey: sessionKey
  };
}

function submitJurnal(payload) {
  var lock = LockService.getScriptLock();
  try {
    validateJournalPayload_(payload);
    if (!SPREADSHEET_ID) throw new Error('Script Property SPREADSHEET_ID belum diisi.');
    lock.waitLock(10000);

    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sessionKey = buildSessionKey_(payload);
    var operation = String(payload.operation || 'create').toLowerCase();

    if (operation === 'update') {
      return updateJurnal_(ss, payload, sessionKey);
    }

    var sheet = getOrCreateSheetInSpreadsheet_(ss, payload.tanggal);
    if (hasExistingSession(sheet, sessionKey, payload)) {
      return { success: true, duplicate: true, message: 'Jurnal ini sudah pernah tersimpan. Data tidak ditambahkan ulang.', rows: 0, sessionKey: sessionKey };
    }

    var count = appendJournalRows_(sheet, payload, sessionKey, new Date());
    sortJournalSheet_(sheet);
    try { refreshMonthlySessionSummaries_(ss); } catch (summaryError) { Logger.log('Gagal memperbarui Rekap Sesi bulanan: ' + summaryError); }
    return { success: true, message: 'Jurnal berhasil disimpan!', rows: count, sessionKey: sessionKey };
  } catch (e) {
    return { success: false, code: 'VALIDATION_ERROR', message: e.toString() };
  } finally {
    try { lock.releaseLock(); } catch (err) {}
  }
}

function setupFilteredSessionCounter_(sheet) {
  // Versi lama menaruh penghitung sesi di P:Q. Penghitung tersebut tidak
  // dapat mengganti angka Count bawaan pada Group by Google Sheets karena
  // Group by pada tabel detail selalu menghitung jumlah baris.
  // Mulai V10, perhitungan sesi dipindahkan ke tab rekap bulanan, misalnya
  // "Rekap Sesi Juli 2026". Satu baris mewakili satu Session Key.
  sheet.getRange('P1:Q2').clearContent().clearFormat();
}

function sessionSummaryHeaders_() {
  return [
    'Kakak Pengajar', 'Tanggal', 'Mata Pelajaran', 'Materi Pelajaran',
    'Jumlah Siswa', 'Hadir', 'Sakit', 'Izin', 'Alpa',
    'Tab Jurnal', 'Timestamp', 'Session Key'
  ];
}

function monthlySummarySheetName_(dateValue) {
  var date = parseJournalDate_(dateValue);
  if (!date) return SESSION_SUMMARY_SHEET_PREFIX + ' Tanpa Tanggal';
  return SESSION_SUMMARY_SHEET_PREFIX + ' ' + MONTH_NAMES_ID[date.getMonth()] + ' ' + date.getFullYear();
}

function monthlySummaryKey_(dateValue) {
  var date = parseJournalDate_(dateValue);
  if (!date) return '0000-00';
  return date.getFullYear() + '-' + ('0' + (date.getMonth() + 1)).slice(-2);
}

function isMonthlySessionSummarySheet_(sheet) {
  var normalized = normalizeSheetName_(sheet.getName());
  return normalized.indexOf(normalizeSheetName_(SESSION_SUMMARY_SHEET_PREFIX) + ' ') === 0;
}

function collectSessionSummaryRowsByMonth_(ss) {
  var groups = {};

  getJournalSheets_(ss, true).forEach(function(sheet) {
    var lastRow = sheet.getLastRow();
    if (lastRow <= 1 || sheet.getLastColumn() < 11) return;

    var rows = sheet.getRange(2, 1, lastRow - 1, 12).getValues();
    rows.forEach(function(row) {
      var sessionKey = sessionIdentityFromRow_(row);
      if (!sessionKey) return;

      if (!groups[sessionKey]) {
        groups[sessionKey] = {
          kakak: row[0],
          tanggal: parseJournalDate_(row[1]) || row[1],
          mapel: row[2],
          materi: row[4],
          jumlah: 0,
          hadir: 0,
          sakit: 0,
          izin: 0,
          alpa: 0,
          sheets: {},
          timestamp: row[9],
          sessionKey: sessionKey
        };
      }

      var group = groups[sessionKey];
      group.jumlah += 1;
      group.sheets[sheet.getName()] = true;

      var status = String(row[8] || 'Hadir').trim().toLowerCase();
      if (status === 'hadir') group.hadir += 1;
      else if (status === 'sakit') group.sakit += 1;
      else if (status === 'izin') group.izin += 1;
      else group.alpa += 1;

      var currentTs = journalTimestampSortValue_(group.timestamp);
      var rowTs = journalTimestampSortValue_(row[9]);
      if (!currentTs || (rowTs && rowTs < currentTs)) group.timestamp = row[9];
    });
  });

  var months = {};
  Object.keys(groups).forEach(function(key) {
    var group = groups[key];
    var monthKey = monthlySummaryKey_(group.tanggal);
    if (!months[monthKey]) {
      months[monthKey] = {
        name: monthlySummarySheetName_(group.tanggal),
        rows: []
      };
    }

    months[monthKey].rows.push([
      group.kakak,
      group.tanggal,
      group.mapel,
      group.materi,
      group.jumlah,
      group.hadir,
      group.sakit,
      group.izin,
      group.alpa,
      Object.keys(group.sheets).sort().join(', '),
      group.timestamp,
      group.sessionKey
    ]);
  });

  Object.keys(months).forEach(function(monthKey) {
    months[monthKey].rows.sort(function(a, b) {
      var dateDiff = journalDateSortValue_(a[1]) - journalDateSortValue_(b[1]);
      if (dateDiff) return dateDiff;
      var teacherDiff = String(a[0] || '').localeCompare(String(b[0] || ''));
      if (teacherDiff) return teacherDiff;
      return journalTimestampSortValue_(a[10]) - journalTimestampSortValue_(b[10]);
    });
  });

  return months;
}

function writeSessionSummarySheet_(sheet, rows) {
  var headers = sessionSummaryHeaders_();
  var existingFilter = sheet.getFilter();
  if (existingFilter) existingFilter.remove();

  // Jangan mengosongkan baris header. Jika tab sudah dikonversi menjadi
  // Google Sheets Table, header tabel wajib selalu berisi teks.
  sheet.showColumns(1, Math.min(sheet.getMaxColumns(), headers.length));
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length)
    .setBackground('#0F766E')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setVerticalAlignment('middle');
  sheet.setFrozenRows(1);
  sheet.setRowHeight(1, 38);

  var oldLastRow = sheet.getLastRow();
  var clearRows = Math.max(oldLastRow - 1, 0);
  if (clearRows) {
    sheet.getRange(2, 1, clearRows, headers.length).clearContent();
  }

  if (rows.length) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
    sheet.getRange(2, 2, rows.length, 1).setNumberFormat('yyyy-mm-dd');
    sheet.getRange(2, 11, rows.length, 1).setNumberFormat('yyyy-mm-dd hh:mm');
    sheet.getRange(2, 1, rows.length, headers.length)
      .setVerticalAlignment('middle')
      .setWrap(true);
  }

  [145, 105, 140, 230, 90, 70, 70, 70, 70, 130, 150, 190].forEach(function(width, index) {
    sheet.setColumnWidth(index + 1, width);
  });

  // Session Key tetap tersedia untuk audit, tetapi tidak perlu terlihat.
  sheet.hideColumns(12);

  // Bila belum menjadi Google Sheets Table, buat filter biasa sebagai fallback.
  try {
    var filterRows = Math.max(rows.length + 1, 2);
    sheet.getRange(1, 1, filterRows, headers.length).createFilter();
  } catch (filterError) {
    // Abaikan bila tab sudah dikonversi menjadi Google Sheets Table.
  }
}

function refreshMonthlySessionSummaries_(ss) {
  var monthlyData = collectSessionSummaryRowsByMonth_(ss);
  var activeNames = {};
  var totalSessions = 0;
  var monthKeys = Object.keys(monthlyData).sort();

  monthKeys.forEach(function(monthKey) {
    var item = monthlyData[monthKey];
    var sheet = ss.getSheetByName(item.name);
    if (!sheet) sheet = ss.insertSheet(item.name);
    writeSessionSummarySheet_(sheet, item.rows);
    activeNames[item.name] = true;
    totalSessions += item.rows.length;
  });

  // Hapus rekap bulanan yang sudah tidak memiliki sesi agar tidak menampilkan
  // data lama setelah jurnal dipindah atau dihapus.
  ss.getSheets().slice().forEach(function(sheet) {
    if (isMonthlySessionSummarySheet_(sheet) && !activeNames[sheet.getName()]) {
      ss.deleteSheet(sheet);
    }
  });

  // Versi V9 memakai satu tab global. Setelah rekap bulanan berhasil dibuat,
  // tab turunan lama tersebut tidak lagi diperlukan.
  var legacy = ss.getSheetByName(SESSION_SUMMARY_SHEET_PREFIX);
  if (legacy) ss.deleteSheet(legacy);

  return {
    totalSessions: totalSessions,
    monthCount: monthKeys.length,
    sheetNames: monthKeys.map(function(key) { return monthlyData[key].name; })
  };
}

function refreshRekapSesi() {
  if (!SPREADSHEET_ID) throw new Error('Script Property SPREADSHEET_ID belum diisi.');
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var result = refreshMonthlySessionSummaries_(ss);
  return 'Rekap sesi bulanan berhasil diperbarui: ' + result.totalSessions +
    ' sesi pada ' + result.monthCount + ' bulan.';
}

function setupHeader(sheet) {
  var headers = [
    "Kakak Pengajar", "Tanggal", "Mata Pelajaran", "Nama Siswa", "Materi Pelajaran",
    "Nilai Harian", "Catatan Akademis", "Catatan Sikap", "Status Kehadiran", "Timestamp", "Session Key", "Sesi"
  ];
  var headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setValues([headers]);
  headerRange.setBackground("#1e293b").setFontColor("#ffffff").setFontWeight("bold").setFontSize(11).setVerticalAlignment("middle");
  sheet.setFrozenRows(1);
  sheet.setRowHeight(1, 38);
  [130,110,130,140,180,90,240,200,120,160,180,65].forEach(function(w, idx) { sheet.setColumnWidth(idx + 1, w); });
  sheet.getRange(1, 1, 1, headers.length).createFilter();
  sheet.getRange(1, 12).setHorizontalAlignment('center');
  setupFilteredSessionCounter_(sheet);
  sheet.hideColumns(11, 2);
}

function applyAutoStyling(sheet, startRow, count, siswaData, colorSet) {
  if (!count) return;

  var backgrounds = [];
  var fontColors = [];
  var fontWeights = [];
  var fontSizes = [];
  var wraps = [];

  for (var i = 0; i < count; i++) {
    var siswa = siswaData[i] || {};
    var isFirst = i === 0;
    var rowBg = isFirst ? colorSet.header : colorSet.base;
    var bg = [rowBg, rowBg, rowBg, rowBg, rowBg, rowBg, rowBg, rowBg, rowBg, rowBg, '#F8FAFC', rowBg];
    var fc = ['#0F172A', '#0F172A', '#0F172A', '#0F172A', '#0F172A', '#0F172A', '#0F172A', '#0F172A', '#0F172A', '#0F172A', '#64748B', '#0F172A'];

    // Nama kakak pengajar tetap disimpan pada setiap baris untuk kebutuhan filter,
    // ekspor, dan proses sistem. Namun, dalam satu Session Key hanya baris pertama
    // yang dibuat terlihat. Pada baris berikutnya warna font kolom A disamakan
    // dengan warna latar sesi agar laporan terbaca sebagai satu kelompok sesi.
    if (!isFirst) fc[0] = rowBg;

    var fw = Array(12).fill(isFirst ? 'bold' : 'normal');
    var fs = Array(12).fill(10);
    fs[10] = 9;
    var wp = Array(12).fill(false);
    wp[6] = true;
    wp[7] = true;

    if (!siswa.hadir) {
      for (var c = 5; c <= 9; c++) bg[c] = '#FEE2E2';
      bg[8] = '#EF4444';
      fc[8] = '#FFFFFF';
      fw[8] = 'bold';
    } else {
      var status = String(siswa.status || '');
      if (status === 'Hadir') { bg[8] = '#D1FAE5'; fc[8] = '#065F46'; fw[8] = 'bold'; }
      else if (status === 'Sakit') { bg[8] = '#FEF3C7'; fc[8] = '#92400E'; fw[8] = 'bold'; }
      else if (status === 'Izin') { bg[8] = '#E0E7FF'; fc[8] = '#3730A3'; fw[8] = 'bold'; }

      var nilai = parseFloat(siswa.nilai);
      if (!isNaN(nilai)) {
        if (nilai >= 80) { bg[5] = '#D1FAE5'; fc[5] = '#065F46'; fw[5] = 'bold'; }
        else if (nilai >= 60) { bg[5] = '#FEF3C7'; fc[5] = '#92400E'; fw[5] = 'bold'; }
        else { bg[5] = '#FEE2E2'; fc[5] = '#991B1B'; fw[5] = 'bold'; }
      }
    }

    backgrounds.push(bg);
    fontColors.push(fc);
    fontWeights.push(fw);
    fontSizes.push(fs);
    wraps.push(wp);
  }

  var range = sheet.getRange(startRow, 1, count, 12);
  range.setBackgrounds(backgrounds)
    .setFontColors(fontColors)
    .setFontWeights(fontWeights)
    .setFontSizes(fontSizes)
    .setWraps(wraps)
    .setBorder(true, true, true, true, false, false, '#94a3b8', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  sheet.getRange(startRow, 12, count, 1).setHorizontalAlignment('center');
  sheet.setRowHeights(startRow, count, 30);
}

// ============================================================
// FITUR: PEMAKAIAN FASILITAS (Interactive Flat Panel, dst.)
// Tab sheet terpisah: "Pemakaian Fasilitas"
// Kolom: Tanggal | Nama Pengajar | Materi Pelajaran | Kelas | Nama Siswa | Timestamp
// ============================================================

function getOrCreateFasilitasSheet_() {
  if (!SPREADSHEET_ID) throw new Error('Script Property SPREADSHEET_ID belum diisi. Buka Apps Script → Project Settings → Script Properties.');
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(SHEET_NAME_FASILITAS);
  if (!sheet) { sheet = ss.insertSheet(SHEET_NAME_FASILITAS); setupFasilitasHeader(sheet);} else { ensureFasilitasHeader(sheet);} return sheet;
}

function setupFasilitasHeader(sheet) {
  var headers = ["Tanggal", "Nama Pengajar", "Fasilitas", "Materi Pelajaran", "Kelas", "Nama Siswa", "Timestamp"];
  var headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setValues([headers]);
  headerRange.setBackground("#1e293b").setFontColor("#ffffff").setFontWeight("bold").setFontSize(11).setVerticalAlignment("middle");
  sheet.setFrozenRows(1);
  sheet.setRowHeight(1, 38);
  [110,140,140,220,90,160,160].forEach(function(w, idx) { sheet.setColumnWidth(idx + 1, w); });
  sheet.getRange(1, 1, 1, headers.length).createFilter();
}


function ensureFasilitasHeader(sheet) {
 var expected=["Tanggal","Nama Pengajar","Fasilitas","Materi Pelajaran","Kelas","Nama Siswa","Timestamp"];
 var current=sheet.getRange(1,1,1,expected.length).getValues()[0];
 var valid=expected.every(function(v,i){return current[i]===v;});
 if(!valid){sheet.getRange(1,1,1,expected.length).setValues([expected]);}
}

function getStudentMap_(){
 return {
  'SD001':'Azzam','SD002':'Fathimah (Mima)','SD003':'Hanif','SD004':'Richie','SD005':'Vishal','SD006':'Zaky',
  'SMP001':'Almira (Mimi)','SMP002':'Brian','SMP003':'Fathur','SMP004':'Ghani','SMP005':'Ihsan','SMP006':'Kenzie','SMP007':'Maryam','SMP008':'Nasib','SMP009':'Rasyid',
  'SMA001':'Amilia','SMA002':'Amira','SMA003':'Cantika','SMA004':'Christo','SMA005':'Diki','SMA006':'Faneya','SMA007':'Farras','SMA008':'Fatih','SMA009':'Feola','SMA010':'Fikri','SMA011':'Jessiah','SMA012':'Miqdam','SMA013':'Obi','SMA014':'Rama','SMA015':'Rausyan','SMA016':'Takaki','SMA017':'Wahyu'
 };
}
// Request ID pemakaian fasilitas disimpan secara internal pada Script Properties.
// Dengan cara ini, pengiriman ganda tetap dicegah tanpa membuat tab RequestLog di spreadsheet.
const FACILITY_REQUEST_PREFIX = 'FACILITY_REQUEST_';
const FACILITY_REQUEST_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const FACILITY_REQUEST_CLEANUP_KEY = 'FACILITY_REQUEST_LAST_CLEANUP';

function facilityRequestPropertyKey_(requestId) {
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(requestId || ''),
    Utilities.Charset.UTF_8
  );
  return FACILITY_REQUEST_PREFIX + Utilities.base64EncodeWebSafe(digest).replace(/=+$/g, '');
}

function cleanupFacilityRequestProperties_(properties, now) {
  var lastCleanup = Number(properties.getProperty(FACILITY_REQUEST_CLEANUP_KEY) || 0);
  if (now - lastCleanup < 24 * 60 * 60 * 1000) return;

  var all = properties.getProperties();
  Object.keys(all).forEach(function(key) {
    if (key.indexOf(FACILITY_REQUEST_PREFIX) !== 0) return;
    var savedAt = Number(all[key] || 0);
    if (!savedAt || now - savedAt > FACILITY_REQUEST_TTL_MS) {
      properties.deleteProperty(key);
    }
  });
  properties.setProperty(FACILITY_REQUEST_CLEANUP_KEY, String(now));
}

function hasProcessedFacilityRequest_(requestId) {
  if (!requestId) return false;
  var properties = PropertiesService.getScriptProperties();
  var now = Date.now();
  cleanupFacilityRequestProperties_(properties, now);
  return Boolean(properties.getProperty(facilityRequestPropertyKey_(requestId)));
}

function markFacilityRequestProcessed_(requestId) {
  if (!requestId) return;
  PropertiesService.getScriptProperties().setProperty(
    facilityRequestPropertyKey_(requestId),
    String(Date.now())
  );
}

// Menghapus tab lama bila masih ada. Data utamanya tidak berada di tab ini.
function removeLegacyRequestLogSheets_() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  ['RequestLog', 'Request Log'].forEach(function(name) {
    var sheet = ss.getSheetByName(name);
    if (sheet) ss.deleteSheet(sheet);
  });
}

// Jalankan satu kali dari editor Apps Script setelah memasang versi kode ini.
// Fungsi ini menghapus tab RequestLog lama, menyembunyikan Session Key,
// mengurutkan jurnal, menerapkan tampilan satu nama pengajar per sesi,
// serta menambahkan penghitung jumlah sesi yang mengikuti filter.
function applyDatabaseCleanup() {
  if (!SPREADSHEET_ID) throw new Error('Script Property SPREADSHEET_ID belum diisi.');
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var journalSheets = getJournalSheets_(ss, true);
  journalSheets.forEach(function(sheet) {
    ensureHeader(sheet);
    sortJournalSheet_(sheet);
    sheet.hideColumns(11, 2);
  });
  removeLegacyRequestLogSheets_();
  var summaryResult = refreshMonthlySessionSummaries_(ss);
  return 'Database berhasil dirapikan. Rekap sesi bulanan diperbarui: ' + summaryResult.totalSessions +
    ' sesi pada ' + summaryResult.monthCount + ' bulan dari ' + journalSheets.length + ' tab jurnal.';
}
function submitFasilitas(payload) {
  try {
    var sheet = getOrCreateFasilitasSheet_();
    var timestamp = new Date();
    var tanggal = payload.tanggal;
    var pengajar = payload.namaPengajar;
    var materi = payload.materiPelajaran;
    var kelas = payload.kelas;
    var requestId = payload.requestId;

    if (!tanggal || !pengajar || !materi || !kelas) {
      return { success:false, code:'VALIDATION_ERROR', message:'Data pemakaian fasilitas belum lengkap.' };
    }

    if (materi && materi.length > 500) {
      return { success:false, code:'VALIDATION_ERROR', message:'Materi terlalu panjang' };
    }

    var siswaList = [];

    if (payload.studentIds && payload.studentIds.length) {
      var studentMap = getStudentMap_();
      siswaList = payload.studentIds.map(function(id) {
        if (!studentMap[id]) throw new Error('Siswa tidak valid: ' + id);
        return studentMap[id];
      });
    } else if (payload.namaSiswa && payload.namaSiswa.length) {
      siswaList = payload.namaSiswa;
    } else if (payload.siswa && payload.siswa.length) {
      siswaList = payload.siswa.map(function(s) {
        return typeof s === 'string' ? s : (s.nama || '');
      }).filter(String);
    }

    if (!siswaList.length) {
      return { success:false, code:'VALIDATION_ERROR', message:'Tidak ada siswa yang dipilih.' };
    }

    var lock = LockService.getScriptLock();

    try {
      lock.waitLock(5000);

      // Bersihkan tab RequestLog lama dan cek duplikasi melalui penyimpanan internal.
      removeLegacyRequestLogSheets_();
      if (requestId && hasProcessedFacilityRequest_(requestId)) {
        return { success:true, code:'DUPLICATE', duplicated:true };
      }

      var startRow = sheet.getLastRow() + 1;

      var rows = siswaList.map(function(namaSiswa) {
        return [tanggal, pengajar, 'Interactive Flat Panel', materi, kelas, namaSiswa, timestamp];
      });

      sheet.getRange(startRow, 1, rows.length, 7).setValues(rows);
      markFacilityRequestProcessed_(requestId);

      return {
        success:true,
        message:'Pemakaian fasilitas berhasil disimpan!',
        rows:rows.length
      };

    } finally {
      try { lock.releaseLock(); } catch (err) {}
    }

  } catch (e) {
    return {
      success:false,
      code:'VALIDATION_ERROR',
      message:e.toString()
    };
  }
}
