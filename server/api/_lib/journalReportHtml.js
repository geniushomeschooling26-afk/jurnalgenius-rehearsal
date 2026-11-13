function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function formatDate(value) {
  const date = new Date(String(value || '').slice(0, 10));
  return Number.isNaN(date.getTime())
    ? String(value || '-')
    : date.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
}

function formatDateTime(value) {
  const date = new Date(value || '');
  return Number.isNaN(date.getTime())
    ? '-'
    : date.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function syncLabel(status) {
  if (status === 'synced') return ['Tersinkron', 'synced'];
  if (status === 'failed') return ['Sync gagal', 'failed'];
  return ['Menunggu sync', 'pending'];
}

function studentRows(session) {
  const students = Array.isArray(session?.payload?.siswa) ? session.payload.siswa : [];
  return students.map((student) => {
    const status = String(student.status || 'Hadir');
    const statusClass = ['Hadir', 'Sakit', 'Izin'].includes(status) ? status.toLowerCase() : 'alpa';
    return `<tr>
      <td data-label="Siswa" class="name">${escapeHtml(student.nama || '-')}</td>
      <td data-label="Status"><span class="status ${statusClass}">${escapeHtml(status)}</span></td>
      <td data-label="Nilai" class="score">${escapeHtml(student.nilai === '' ? '-' : student.nilai)}</td>
      <td data-label="Catatan Akademis" class="note">${escapeHtml(student.catatanAkademis || '-')}</td>
      <td data-label="Catatan Sikap" class="note">${escapeHtml(student.catatanSikap || '-')}</td>
    </tr>`;
  }).join('');
}

function sessionHtml(session, index) {
  const students = Array.isArray(session?.payload?.siswa) ? session.payload.siswa : [];
  const [label, syncClass] = syncLabel(session.sheetSyncStatus);
  return `<section class="session">
    <div class="sessionHead">
      <div class="sessionTitle"><div><p>Sesi #${index + 1}</p><h2>${escapeHtml(session.mapel || 'Mata Pelajaran')}</h2></div><span>${escapeHtml(formatDate(session.tanggal))}</span></div>
      <div class="meta"><span>${students.length} siswa</span><span>Input: ${escapeHtml(formatDateTime(session.submittedAt))}</span><span class="sync ${syncClass}">${label}</span></div>
      <div class="materi"><b>Materi:</b> ${escapeHtml(session.materi || '-')}</div>
      ${session.sheetSyncStatus === 'failed' && session.sheetSyncError ? `<div class="syncError">${escapeHtml(session.sheetSyncError)}</div>` : ''}
    </div>
    <table><thead><tr><th>Siswa</th><th>Status</th><th>Nilai</th><th>Catatan Akademis</th><th>Catatan Sikap</th></tr></thead><tbody>${studentRows(session)}</tbody></table>
  </section>`;
}

export function buildJournalReportHtml(report, csvUrl) {
  const { stats, kakak, sessions } = report;
  const generatedAt = new Date().toLocaleString('id-ID', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const body = sessions.length
    ? sessions.map(sessionHtml).join('')
    : `<section class="empty"><h2>Belum ada jurnal untuk ${escapeHtml(kakak)}</h2><p>Belum ada jurnal di database Supabase untuk akun ini.</p></section>`;
  const avg = stats.averageScore == null ? '-' : stats.averageScore;

  return `<!doctype html><html lang="id"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Laporan Jurnal ${escapeHtml(kakak)}</title>
  <style>:root{--blue:#2563eb;--ink:#0f172a;--muted:#64748b;--line:#e2e8f0;--bg:#f8fafc}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:Inter,Arial,sans-serif;line-height:1.45}.page{max-width:1080px;margin:auto;padding:28px 16px 56px}.hero,.session{background:#fff;border:1px solid var(--line);border-radius:24px;box-shadow:0 10px 28px rgba(15,23,42,.06)}.hero{padding:24px;margin-bottom:16px;background:linear-gradient(135deg,#fff,#eff6ff)}.brand{font-weight:900;color:var(--blue);font-size:13px;text-transform:uppercase;letter-spacing:.04em}.hero h1{font-size:32px;margin:7px 0 6px}.muted{color:var(--muted);font-size:13px}.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:18px}.btn{border:0;border-radius:999px;padding:11px 15px;font-weight:900;text-decoration:none;cursor:pointer}.primary{background:var(--blue);color:#fff}.ghost{background:#e2e8f0;color:var(--ink)}.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:16px 0}.stat{background:#fff;border:1px solid var(--line);border-radius:20px;padding:16px}.stat b{font-size:28px;display:block}.stat span{font-size:12px;color:var(--muted);font-weight:800}.syncSummary{margin-top:10px;font-size:12px;color:#475569;font-weight:800}.session{margin:16px 0;overflow:hidden}.sessionHead{padding:18px 20px;background:#eff6ff;border-bottom:1px solid #dbeafe}.sessionTitle{display:flex;justify-content:space-between;gap:14px}.sessionTitle p{margin:0 0 3px;color:var(--blue);font-weight:900;font-size:12px}.sessionTitle h2{margin:0;font-size:21px}.sessionTitle>span,.meta span{background:#fff;border:1px solid #bfdbfe;color:#1d4ed8;border-radius:999px;padding:6px 10px;font-weight:900;font-size:12px}.meta{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.meta .sync.synced{color:#166534;border-color:#bbf7d0;background:#f0fdf4}.meta .sync.pending{color:#92400e;border-color:#fde68a;background:#fffbeb}.meta .sync.failed{color:#991b1b;border-color:#fecaca;background:#fef2f2}.materi{margin-top:12px;color:#334155}.syncError{margin-top:8px;color:#991b1b;font-size:12px;font-weight:800}table{width:100%;border-collapse:collapse}th{background:#f8fafc;color:#475569;text-align:left;font-size:12px;padding:11px;border-bottom:1px solid var(--line)}td{vertical-align:top;padding:13px 11px;border-bottom:1px solid var(--line);font-size:13px}.name{font-weight:900}.score{text-align:center;font-weight:900}.note{color:#334155}.status{border-radius:999px;padding:5px 9px;font-weight:900;font-size:12px;display:inline-block}.hadir{background:#dcfce7;color:#166534}.sakit{background:#fef3c7;color:#92400e}.izin{background:#e0e7ff;color:#3730a3}.alpa{background:#fee2e2;color:#991b1b}.empty{background:#fff;border:1px dashed #cbd5e1;border-radius:24px;padding:30px;text-align:center}@media(max-width:760px){.page{padding:16px 10px 40px}.hero h1{font-size:25px}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}table,thead,tbody,tr,th,td{display:block}thead{display:none}tr{padding:10px;border-bottom:1px solid var(--line)}td{border:0;padding:6px 10px}.score{text-align:left}td:before{content:attr(data-label);display:block;font-size:11px;color:var(--muted);font-weight:900;text-transform:uppercase}}@media print{body{background:#fff}.page{max-width:none;padding:0}.hero,.session{box-shadow:none}.actions{display:none}.session{page-break-inside:avoid}}</style></head>
  <body><main class="page"><section class="hero"><div class="brand">Genius Homeschooling</div><h1>Laporan Jurnal Pengajar</h1><div class="muted">Kakak pengajar: <b>${escapeHtml(kakak)}</b> · Dibuat: ${escapeHtml(generatedAt)} · Sumber: Supabase</div><div class="syncSummary">Google Sheet: ${stats.sync.synced} tersinkron · ${stats.sync.pending} menunggu · ${stats.sync.failed} gagal</div><div class="actions"><button class="btn primary" onclick="window.print()">Print / Simpan PDF</button><a class="btn ghost" href="${escapeHtml(csvUrl)}">Unduh CSV</a></div></section>
  <section class="stats"><div class="stat"><b>${stats.sessions}</b><span>Total sesi</span></div><div class="stat"><b>${stats.studentRows}</b><span>Total catatan siswa</span></div><div class="stat"><b>${stats.hadir}</b><span>Hadir</span></div><div class="stat"><b>${escapeHtml(avg)}</b><span>Rata-rata nilai</span></div></section>${body}</main></body></html>`;
}
