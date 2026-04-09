import type { ImportSummary } from '@c6/shared';

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export async function uploadCsv(file: File): Promise<ImportSummary> {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${BASE_URL}/imports`, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ message: res.statusText }));
    throw { status: res.status, message: error.message ?? res.statusText };
  }

  return res.json() as Promise<ImportSummary>;
}
