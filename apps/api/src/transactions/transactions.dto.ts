export interface TransactionDto {
  id: string;
  source: 'statement' | 'invoice';
  date: string;
  accountingDate?: string;
  title?: string;
  description: string;
  amount: number;
  type: 'credit' | 'debit';
  balance?: number;
  cardLast4?: string;
  effectiveCategory: string;
  categoryAuto?: string;
  installmentCurrent?: number;
  installmentTotal?: number;
  amountUsd?: number;
  exchangeRate?: number;
  isInvoicePayment: boolean;
  isDuplicate: boolean;
}

export interface TransactionListResponse {
  data: TransactionDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface GetTransactionsQuery {
  from?: string;
  to?: string;
  category?: string;
  card?: string;
  source?: string;
  type?: string;
  page?: number;
  pageSize?: number;
}

export interface UpdateCategoryBody {
  categoryName: string;
}
