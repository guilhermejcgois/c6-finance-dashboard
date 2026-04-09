export interface ParseWarning {
  line?: number;
  message: string;
}

export interface RawStatementRow {
  'Data Lançamento': string;
  'Data Contábil': string;
  'Título': string;
  'Descrição': string;
  'Entrada(R$)': string;
  'Saída(R$)': string;
  'Saldo do Dia(R$)': string;
}

export interface RawInvoiceRow {
  'Data de Compra': string;
  'Nome no Cartão': string;
  'Final do Cartão': string;
  'Categoria': string;
  'Descrição': string;
  'Parcela': string;
  'Valor (em US$)': string;
  'Cotação (em R$)': string;
  'Valor (em R$)': string;
}

export interface ParsedStatement {
  metadata: {
    agency?: string;
    account?: string;
    generatedAt?: string;
    periodStart?: string;
    periodEnd?: string;
  };
  rows: RawStatementRow[];
  warnings: ParseWarning[];
}

export interface ParsedInvoice {
  rows: RawInvoiceRow[];
  warnings: ParseWarning[];
}

export interface NormalizedTransaction {
  importFileId: string;
  source: 'statement' | 'invoice';
  date: Date;
  accountingDate?: Date;
  title?: string;
  description: string;
  amount: number;
  type: 'credit' | 'debit';
  balance?: number;
  cardLast4?: string;
  categoryAuto?: string;
  installmentCurrent?: number;
  installmentTotal?: number;
  amountUsd?: number;
  exchangeRate?: number;
  isInvoicePayment: boolean;
  isDuplicate: boolean;
}

export interface CategoryRule {
  pattern: string;
  matchType: 'prefix' | 'contains' | 'exact';
  categoryName: string;
  priority: number;
}
