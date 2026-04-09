export type TransactionSource = 'statement' | 'invoice';
export type TransactionType = 'credit' | 'debit';

// Modelo interno usado pela lib csv-parser e API
export interface Transaction {
  id: string;
  importFileId: string;
  source: TransactionSource;
  date: string;
  accountingDate?: string;
  title?: string;
  description?: string;
  amount: number;
  type: TransactionType;
  balance?: number;
  cardLast4?: string;
  categoryAuto?: string;
  categoryEffective?: string;
  installmentCurrent?: number;
  installmentTotal?: number;
  amountUsd?: number;
  exchangeRate?: number;
  isInvoicePayment: boolean;
  isDuplicate: boolean;
}

// DTO retornado pela API REST para o frontend
export interface TransactionDto {
  id: string;
  source: TransactionSource;
  date: string;
  accountingDate?: string;
  title?: string;
  description: string;
  amount: number;
  type: TransactionType;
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

export interface GetTransactionsParams {
  from?: string;
  to?: string;
  category?: string;
  card?: string;
  source?: string;
  type?: string;
  page?: number;
  pageSize?: number;
}
