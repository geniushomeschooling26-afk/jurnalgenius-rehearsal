export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(410).json({
    success: false,
    error: { code: 'LEGACY_GAS_DISABLED' },
    message: 'History Google Sheet legacy sudah dinonaktifkan. Gunakan /api/journals.',
  });
}
