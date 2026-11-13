import { hasValidAdminSession } from './adminSession.js';

export function requireAdminSession(req, res) {
  if (hasValidAdminSession(req)) return true;
  res.status(401).json({
    success: false,
    message: 'Sesi admin tidak valid atau sudah berakhir.',
    error: { code: 'ADMIN_UNAUTHORIZED' },
  });
  return false;
}
