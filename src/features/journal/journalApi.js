async function readApiResponse(response, endpoint) {
  const text = await response.text();
  if (!text?.trim()) {
    return {
      success: false,
      message: `Server mengembalikan response kosong. Jika test lokal, gunakan \`npx vercel dev\` agar endpoint ${endpoint} aktif.`,
    };
  }

  try { return JSON.parse(text); } catch {
    const isHtml = text.startsWith('<!doctype') || text.startsWith('<html');
    return {
      success: false,
      message: isHtml
        ? `Endpoint ${endpoint} tidak aktif atau mengembalikan HTML. Untuk test submit lokal gunakan \`npx vercel dev\`, bukan hanya \`npm run dev\`.`
        : text,
    };
  }
}

function apiError(result, fallback) {
  const error = new Error(result?.message || fallback);
  error.code = result?.error?.code || '';
  error.details = result?.error?.details;
  return error;
}

async function postJournal(endpoint, payload) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await readApiResponse(response, endpoint);
  if (!response.ok || !result.success) throw apiError(result, 'Gagal menyimpan jurnal.');
  return result;
}

export function sendJournalPayload(payload) {
  return postJournal('/api/journals', payload);
}

async function fetchSessionsFrom(endpoint, kakak) {
  const url = `${endpoint}?kakak=${encodeURIComponent(kakak)}&limit=100`;
  const response = await fetch(url);
  const data = await readApiResponse(response, endpoint);
  if (!response.ok || !data.success) throw apiError(data, 'Riwayat jurnal tidak dapat dimuat.');
  return Array.isArray(data.sessions) ? data.sessions : [];
}

export function fetchJournalSessions(kakak) {
  return fetchSessionsFrom('/api/journals', kakak);
}
