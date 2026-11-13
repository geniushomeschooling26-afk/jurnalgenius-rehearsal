import {blockLegacyM143} from './_lib/legacyClosureM143.js';
import { syncSecretIsValid } from './_lib/syncAuth.js';
import { getSyncStatusByTeacher } from './_lib/syncStatus.js';
import { beginRequest, logRequestError } from './_lib/requestContext.js';

export default async function handler(req, res) {
  if(blockLegacyM143(req,res))return;
  const context = beginRequest(req, res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, message: 'Method not allowed.' });
  }
  if (!syncSecretIsValid(req)) {
    return res.status(401).json({ success: false, message: 'Operational secret tidak valid.' });
  }

  const kakak = String(req.query.kakak || '').trim();
  if (!kakak) return res.status(400).json({ success: false, message: 'Parameter kakak wajib diisi.' });

  try {
    const data = await getSyncStatusByTeacher(kakak);
    return res.status(200).json({ success: true, kakak, ...data });
  } catch (error) {
    logRequestError(context, 'sync_status_read_failed', error, { kakak });
    return res.status(503).json({ success: false, message: 'Status sinkronisasi belum dapat dimuat.' });
  }
}
