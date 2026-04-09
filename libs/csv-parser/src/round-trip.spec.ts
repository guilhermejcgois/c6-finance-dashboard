import { detectFileType } from './detector';
import { normalize } from './normalizer';
import { parseInvoice } from './invoice-parser';
import { parseStatement } from './statement-parser';
import { CategoryRule, NormalizedTransaction } from './types';

const NO_RULES: CategoryRule[] = [];
const IMPORT_FILE_ID = 'round-trip-test';

// ─── Helpers de serialização ────────────────────────────────────────────────

function formatDateBR(date: Date): string {
  const d = date.getUTCDate().toString().padStart(2, '0');
  const m = (date.getUTCMonth() + 1).toString().padStart(2, '0');
  const y = date.getUTCFullYear();
  return `${d}/${m}/${y}`;
}

function formatDecimalBR(value: number | undefined): string {
  if (value === undefined || value === null) return '';
  return value.toFixed(2).replace('.', ',');
}

/**
 * Serializa NormalizedTransaction[] de volta ao formato CSV de extrato (separador vírgula).
 */
function serializeStatement(transactions: NormalizedTransaction[]): string {
  const header = 'Data Lançamento,Data Contábil,Título,Descrição,Entrada(R$),Saída(R$),Saldo do Dia(R$)';
  const rows = transactions.map((tx) => {
    const entrada = tx.type === 'credit' ? formatDecimalBR(tx.amount) : '';
    const saida = tx.type === 'debit' ? formatDecimalBR(Math.abs(tx.amount)) : '';
    const dataLancamento = formatDateBR(tx.date);
    const dataContabil = tx.accountingDate ? formatDateBR(tx.accountingDate) : dataLancamento;
    return [
      dataLancamento,
      dataContabil,
      tx.title ?? '',
      tx.description,
      entrada,
      saida,
      formatDecimalBR(tx.balance),
    ].join(',');
  });
  return [header, ...rows].join('\n');
}

/**
 * Serializa NormalizedTransaction[] de volta ao formato CSV de fatura (separador ponto-e-vírgula).
 */
function serializeInvoice(transactions: NormalizedTransaction[]): string {
  const header = 'Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)';
  const rows = transactions.map((tx) => {
    const parcela =
      tx.installmentCurrent === 1 && tx.installmentTotal === 1
        ? 'Única'
        : `${tx.installmentCurrent}/${tx.installmentTotal}`;
    return [
      formatDateBR(tx.date),
      tx.title ?? '',
      tx.cardLast4 ?? '',
      tx.categoryAuto ?? '',
      tx.description,
      parcela,
      formatDecimalBR(tx.amountUsd ?? 0),
      formatDecimalBR(tx.exchangeRate ?? 0),
      formatDecimalBR(tx.amount),
    ].join(';');
  });
  return [header, ...rows].join('\n');
}

// ─── Fixtures ───────────────────────────────────────────────────────────────

const STATEMENT_CSV = `Agência,1
Conta,8379750
Período,01/01/2025,31/01/2025
Data Lançamento,Data Contábil,Título,Descrição,Entrada(R$),Saída(R$),Saldo do Dia(R$)
10/01/2025,10/01/2025,Pix enviado,Pagamento João,,100,00,4900,00
15/01/2025,15/01/2025,Pix recebido,Salário,5000,00,,9900,00
20/01/2025,20/01/2025,Boleto,Conta de luz,,250,00,9650,00
`;

const INVOICE_CSV = `Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)
05/01/2025;MERCADO LIVRE;7092;Compras Online;Produto A;Única;0,00;0,00;150,00
10/01/2025;AMAZON;7698;Eletrônicos;Notebook;3/12;0,00;0,00;500,00
15/01/2025;NETFLIX;7092;Entretenimento;Assinatura;Única;0,00;0,00;55,90
`;

// ─── Testes ──────────────────────────────────────────────────────────────────

describe('round-trip: parse → normalizar → serializar → parse', () => {
  describe('extrato', () => {
    it('deve produzir conjunto equivalente ao original após round-trip', () => {
      // Parse original
      const { data: originalData } = parseStatement(STATEMENT_CSV);
      const { transactions: originalTxs } = normalize(originalData, 'statement', NO_RULES, IMPORT_FILE_ID);

      // Serializa de volta para CSV
      const serialized = serializeStatement(originalTxs);

      // Verifica que o CSV serializado é detectado como extrato
      expect(detectFileType(serialized).type).toBe('statement');

      // Re-parse do CSV serializado
      const { data: reparsedData } = parseStatement(serialized);
      const { transactions: reparsedTxs } = normalize(reparsedData, 'statement', NO_RULES, IMPORT_FILE_ID);

      // Compara quantidade de transações
      expect(reparsedTxs).toHaveLength(originalTxs.length);

      // Compara campos essenciais de cada transação
      for (let i = 0; i < originalTxs.length; i++) {
        const orig = originalTxs[i];
        const reparsed = reparsedTxs[i];

        expect(reparsed.date.toISOString()).toBe(orig.date.toISOString());
        expect(reparsed.amount).toBeCloseTo(orig.amount, 2);
        expect(reparsed.type).toBe(orig.type);
        expect(reparsed.title).toBe(orig.title);
        expect(reparsed.description).toBe(orig.description);
      }
    });
  });

  describe('fatura', () => {
    it('deve produzir conjunto equivalente ao original após round-trip', () => {
      // Parse original
      const { data: originalData } = parseInvoice(INVOICE_CSV);
      const { transactions: originalTxs } = normalize(originalData, 'invoice', NO_RULES, IMPORT_FILE_ID);

      // Serializa de volta para CSV
      const serialized = serializeInvoice(originalTxs);

      // Verifica que o CSV serializado é detectado como fatura
      expect(detectFileType(serialized).type).toBe('invoice');

      // Re-parse do CSV serializado
      const { data: reparsedData } = parseInvoice(serialized);
      const { transactions: reparsedTxs } = normalize(reparsedData, 'invoice', NO_RULES, IMPORT_FILE_ID);

      // Compara quantidade de transações
      expect(reparsedTxs).toHaveLength(originalTxs.length);

      // Compara campos essenciais de cada transação
      for (let i = 0; i < originalTxs.length; i++) {
        const orig = originalTxs[i];
        const reparsed = reparsedTxs[i];

        expect(reparsed.date.toISOString()).toBe(orig.date.toISOString());
        expect(reparsed.amount).toBeCloseTo(orig.amount, 2);
        expect(reparsed.type).toBe(orig.type);
        expect(reparsed.installmentCurrent).toBe(orig.installmentCurrent);
        expect(reparsed.installmentTotal).toBe(orig.installmentTotal);
        expect(reparsed.cardLast4).toBe(orig.cardLast4);
      }
    });
  });
});
