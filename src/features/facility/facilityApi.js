export async function submitFacilityUsage(payload) {
  const response = await fetch('/api/submit-fasilitas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recordType: 'fasilitas', ...payload }),
  });

  let data = {};
  try {
    data = await response.json();
  } catch {
    data = { success: false, message: 'Respons server tidak valid.' };
  }

  if (!response.ok || data.success === false) {
    throw new Error(data.message || 'Gagal menyimpan data pemakaian fasilitas.');
  }

  return data;
}
