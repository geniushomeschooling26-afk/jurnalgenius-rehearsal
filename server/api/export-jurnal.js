import {blockLegacyM143} from './_lib/legacyClosureM143.js';
import {blockLegacyTeacherJournal} from './_lib/teacherJournalM143.js';
import { getJournalReport, journalReportToCsv } from './_lib/journalReportData.js';
import { buildJournalReportHtml } from './_lib/journalReportHtml.js';
import { enforceRateLimit } from './_lib/rateLimit.js';
import { beginRequest, logRequestError } from './_lib/requestContext.js';

function safeFilename(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'kakak';
}

export default async function handler(req, res) {
  if(blockLegacyTeacherJournal(req,res)||blockLegacyM143(req,res))return;
  const context = beginRequest(req, res);
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const kakak = String(req.query.kakak || '').trim();
  if (!kakak) return res.status(400).json({ success: false, message: 'Parameter kakak wajib diisi.' });

  const format = String(req.query.format || 'csv').toLowerCase();
  const wantsHtml = format === 'html' || format === 'report';
  if (!wantsHtml && format !== 'csv') {
    return res.status(400).json({ success: false, message: 'Format laporan harus html atau csv.' });
  }
  if (String(req.query.source || '').toLowerCase() === 'legacy') {
    return res.status(410).json({
      success: false,
      error: { code: 'LEGACY_GAS_DISABLED' },
      message: 'Laporan legacy Google Sheet sudah dinonaktifkan. Gunakan laporan Supabase.',
    });
  }

  const allowed = await enforceRateLimit(req, res, { scope: 'journal-export', limit: 20 });
  if (!allowed) return;

  try {
    const report = await getJournalReport(kakak, 500);
    const csv = journalReportToCsv(report);
    const date = new Date().toISOString().slice(0, 10);
    const filename = `jurnal-${safeFilename(kakak)}-${date}`;
    res.setHeader('Cache-Control', 'no-store');

    if (wantsHtml) {
      const csvUrl = `/api/export-jurnal?kakak=${encodeURIComponent(kakak)}&format=csv`;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `inline; filename="${filename}.html"`);
      return res.status(200).send(buildJournalReportHtml(report, csvUrl));
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
    return res.status(200).send(csv);
  } catch (error) {
    logRequestError(context, 'journal_report_failed', error, { kakak });
    return res.status(503).json({ success: false, message: 'Laporan jurnal belum dapat dimuat dari Supabase.' });
  }
}
