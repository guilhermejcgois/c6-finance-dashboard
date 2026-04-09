const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

interface ApiError {
  status: number;
  message: string;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options?.headers },
    ...options,
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ message: res.statusText }));
    throw { status: res.status, message: error.message ?? res.statusText } as ApiError;
  }

  return res.json() as Promise<T>;
}

export const api = { request };
