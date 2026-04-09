import { CategoryRule, NormalizedTransaction, ParsedInvoice, ParsedStatement, ParseWarning } from './types';

const INVOICE_PAYMENT_PREFIX = 'PGTO FAT CARTAO C6';

function parseDecimalBR(value: string): number {
  if (!value || value.trim() === '') return 0;
  // Remove separadores de milhar e converte vírgula decimal para ponto
  const normalized = value.trim().replace(/\./g, '').replace(',', '.');
  const parsed = parseFloat(normalized);
  return isNaN(parsed) ? 0 : parsed;
}

function parseDateBR(value: string): Date | undefined {
  if (!value || value.trim() === '') return undefined;
  const parts = value.trim().split('/');
  if (parts.length !== 3) return undefined;
  const [day, month, year] = parts;
  const date = new Date(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T00:00:00.000Z`);
  return isNaN(date.getTime()) ? undefined : date;
}

function applyRules(title: string, rules: CategoryRule[]): string {
  const sorted = [...rules].sort((a, b) => b.priority - a.priority);
  for (const rule of sorted) {
    if (matchesRule(title, rule)) return rule.categoryName;
  }
  return 'Sem Categoria';
}

function matchesRule(title: string, rule: CategoryRule): boolean {
  const t = title.toLowerCase();
  const p = rule.pattern.toLowerCase();
  switch (rule.matchType) {
    case 'prefix':
      return t.startsWith(p);
    case 'contains':
      return t.includes(p);
    case 'exact':
      return t === p;
    default:
      return false;
  }
}

function parseInstallment(
  parcela: string,
  lineNumber: number,
  warnings: ParseWarning[]
): { current: number; total: number } | null {
  if (parcela.trim() === 'Única') {
    return { current: 1, total: 1 };
  }

  const match = parcela.trim().match(/^(\d+)\/(\d+)$/);
  if (match) {
    return { current: parseInt(match[1], 10), total: parseInt(match[2], 10) };
  }

  warnings.push({
    line: lineNumber,
    message: `Formato de parcela inválido: "${parcela}"`,
  });
  return null;
}

export function normalize(
  parsed: ParsedStatement | ParsedInvoice,
  type: 'statement' | 'invoice',
  rules: CategoryRule[],
  importFileId: string
): { transactions: NormalizedTransaction[]; warnings: ParseWarning[] } {
  const warnings: ParseWarning[] = [];
  const transactions: NormalizedTransaction[] = [];

  if (type === 'statement') {
    const statement = parsed as ParsedStatement;

    for (let i = 0; i < statement.rows.length; i++) {
      const row = statement.rows[i];
      const lineNumber = i + 1;

      const date = parseDateBR(row['Data Lançamento']);
      if (!date) {
        warnings.push({ line: lineNumber, message: `Data de lançamento inválida: "${row['Data Lançamento']}"` });
        continue;
      }

      const entrada = parseDecimalBR(row['Entrada(R$)']);
      const saida = parseDecimalBR(row['Saída(R$)']);
      const amount = entrada > 0 ? entrada : -saida;
      const transactionType: 'credit' | 'debit' = entrada > 0 ? 'credit' : 'debit';

      const title = row['Título']?.trim();
      const isInvoicePayment = title?.startsWith(INVOICE_PAYMENT_PREFIX) ?? false;
      const categoryAuto = applyRules(title ?? '', rules);

      const tx: NormalizedTransaction = {
        importFileId,
        source: 'statement',
        date,
        accountingDate: parseDateBR(row['Data Contábil']),
        title,
        description: row['Descrição']?.trim() ?? '',
        amount,
        type: transactionType,
        balance: parseDecimalBR(row['Saldo do Dia(R$)']),
        categoryAuto,
        isInvoicePayment,
        isDuplicate: false,
      };

      transactions.push(tx);
    }
  } else {
    const invoice = parsed as ParsedInvoice;

    for (let i = 0; i < invoice.rows.length; i++) {
      const row = invoice.rows[i];
      const lineNumber = i + 1;

      const date = parseDateBR(row['Data de Compra']);
      if (!date) {
        warnings.push({ line: lineNumber, message: `Data de compra inválida: "${row['Data de Compra']}"` });
        continue;
      }

      const installment = parseInstallment(row['Parcela'], lineNumber, warnings);
      if (!installment) continue;

      const amount = parseDecimalBR(row['Valor (em R$)']);
      const transactionType: 'credit' | 'debit' = amount >= 0 ? 'debit' : 'credit';

      const amountUsdRaw = parseDecimalBR(row['Valor (em US$)']);
      const exchangeRateRaw = parseDecimalBR(row['Cotação (em R$)']);

      const tx: NormalizedTransaction = {
        importFileId,
        source: 'invoice',
        date,
        description: row['Descrição']?.trim() ?? '',
        title: row['Nome no Cartão']?.trim(),
        amount,
        type: transactionType,
        cardLast4: row['Final do Cartão']?.trim(),
        categoryAuto: row['Categoria']?.trim() || 'Sem Categoria',
        installmentCurrent: installment.current,
        installmentTotal: installment.total,
        amountUsd: amountUsdRaw > 0 ? amountUsdRaw : undefined,
        exchangeRate: exchangeRateRaw > 0 ? exchangeRateRaw : undefined,
        isInvoicePayment: false,
        isDuplicate: false,
      };

      transactions.push(tx);
    }
  }

  return { transactions, warnings };
}
