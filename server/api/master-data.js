import {blockLegacyM143} from './_lib/legacyClosureM143.js';
import {blockLegacyTeacherJournal} from './_lib/teacherJournalM143.js';
import { getActiveMasterData } from './_lib/masterData.js';

export default async function handler(req, res) {
  if(blockLegacyTeacherJournal(req,res)||blockLegacyM143(req,res))return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, message: 'Method not allowed.' });
  }

  const startedAt = Date.now();
  try {
    const data = await getActiveMasterData();
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
    return res.status(200).json({
      success: true,
      source: 'supabase',
      ...data,
      databaseDurationMs: Date.now() - startedAt,
    });
  } catch (error) {
    console.error('Master data read failed', {
      message: error?.message,
      durationMs: Date.now() - startedAt,
    });
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({
      success: false,
      message: 'Master data belum dapat dimuat dari Supabase.',
    });
  }
}
