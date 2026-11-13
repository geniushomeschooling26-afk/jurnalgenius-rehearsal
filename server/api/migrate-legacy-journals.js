export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(410).json({
    success: false,
    error: { code: 'LEGACY_MIGRATION_CLOSED' },
    message: 'Migrasi history legacy sudah ditutup setelah cutover Supabase.',
  });
}
