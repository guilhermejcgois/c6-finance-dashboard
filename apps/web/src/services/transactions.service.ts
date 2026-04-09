import type { TransactionDto, TransactionListResponse, GetTransactionsParams } from '@c6/shared';
import { api } from './api';

export async function getTransactions(
  params: GetTransactionsParams = {}
): Promise<TransactionListResponse> {
  const query = new URLSearchParams();

  if (params.from) query.set('from', params.from);
  if (params.to) query.set('to', params.to);
  if (params.category) query.set('category', params.category);
  if (params.card) query.set('card', params.card);
  if (params.source) query.set('source', params.source);
  if (params.type) query.set('type', params.type);
  if (params.page != null) query.set('page', String(params.page));
  if (params.pageSize != null) query.set('pageSize', String(params.pageSize));

  const qs = query.toString();
  return api.request<TransactionListResponse>(`/transactions${qs ? `?${qs}` : ''}`);
}

export async function updateTransactionCategory(
  id: string,
  categoryName: string
): Promise<TransactionDto> {
  return api.request<TransactionDto>(`/transactions/${id}/category`, {
    method: 'PATCH',
    body: JSON.stringify({ categoryName }),
  });
}
