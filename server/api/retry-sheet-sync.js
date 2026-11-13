import {blockLegacyM143} from './_lib/legacyClosureM143.js';
import {blockLegacyTeacherJournal} from './_lib/teacherJournalM143.js';
import { syncSecretIsValid } from './_lib/syncAuth.js';
import { findSheetSyncRetryCandidate, getSheetSyncContext, syncJournalToSheet } from './_lib/sheetSyncService.js';
import { beginRequest, logRequestError } from './_lib/requestContext.js';

export default async function handler(req, res) {
  if(blockLegacyTeacherJournal(req,res)||blockLegacyM143(req,res))return;
  const requestContext = beginRequest(req, res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Method not allowed.' });
  }
  if (!syncSecretIsValid(req)) {
    return res.status(401).json({ success: false, message: 'Sync secret tidak valid.' });
  }

  try {
    const requestedId = String(req.body?.journalId || '').trim();
    const context = requestedId
      ? await getSheetSyncContext(requestedId)
      : await findSheetSyncRetryCandidate();
    if (!context) {
      return res.status(200).json({ success: true, retried: false, message: 'Tidak ada jurnal yang perlu disinkronkan ulang.' });
    }

    const result = await syncJournalToSheet(context);
    return res.status(200).json({ ...result, retried: true });
  } catch (error) {
    logRequestError(requestContext, 'sheet_sync_retry_failed', error);
    return res.status(502).json({
      ...(error.syncResult || { success: false }),
      retried: true,
      message: 'Retry sinkronisasi Google Sheet belum berhasil.',
    });
  }
}
