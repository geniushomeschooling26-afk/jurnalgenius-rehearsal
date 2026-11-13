export async function fetchMasterData() {
  const response = await fetch('/api/master-data');
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch {}

  if (!response.ok || !data?.success) {
    throw new Error(data?.message || 'Master data belum dapat dimuat.');
  }
  return data;
}
