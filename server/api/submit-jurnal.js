export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(410).json({
    success: false,
    error: { code: 'LEGACY_GAS_DISABLED' },
    message: 'Endpoint jurnal legacy sudah dinonaktifkan. Gunakan /api/journals.',
  });
}
