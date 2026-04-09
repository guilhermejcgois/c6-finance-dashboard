import { normalize } from './normalizer';
import { CategoryRule, ParsedInvoice, ParsedStatement } from './types';

const NO_RULES: CategoryRule[] = [];

const IMPORT_FILE_ID = 'file-001';

function makeStatement(rows: Partial<Record<string, string>>[]): ParsedStatement {
  return {
    metadata: { agency: '1', account: '8379750', periodStart: '01/01/2025', periodEnd: '31/01/2025' },
    rows: rows.map((r) => ({
      'Data Lançamento': r['Data Lançamento'] ?? '10/01/2025',
      'Data Contábil': r['Data Contábil'] ?? '10/01/2025',
      'Título': r['Título'] ?? 'Pix enviado',
      'Descrição': r['Descrição'] ?? 'Descrição teste',
      'Entrada(R$)': r['Entrada(R$)'] ?? '',
      'Saída(R$)': r['Saída(R$)'] ?? '',
      'Saldo do Dia(R$)': r['Saldo do Dia(R$)'] ?? '1000,00',
    })),
    warnings: [],
  };
}

function makeInvoice(rows: Partial<Record<string, string>>[]): ParsedInvoice {
  return {
    rows: rows.map((r) => ({
      'Data de Compra': r['Data de Compra'] ?? '10/01/2025',
      'Nome no Cartão': r['Nome no Cartão'] ?? 'LOJA TESTE',
      'Final do Cartão': r['Final do Cartão'] ?? '7092',
      'Categoria': r['Categoria'] ?? 'Compras Online',
      'Descrição': r['Descrição'] ?? 'Descrição teste',
      'Parcela': r['Parcela'] ?? 'Única',
      'Valor (em US$)': r['Valor (em US$)'] ?? '0,00',
      'Cotação (em R$)': r['Cotação (em R$)'] ?? '0,00',
      'Valor (em R$)': r['Valor (em R$)'] ?? '100,00',
    })),
    warnings: [],
  };
}

describe('normalize', () => {
  describe('normalização de linha de extrato', () => {
    it('deve produzir transação com source statement', () => {
      const parsed = makeStatement([{ 'Saída(R$)': '100,00' }]);
      const { transactions } = normalize(parsed, 'statement', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].source).toBe('statement');
    });

    it('deve calcular amount negativo para saída', () => {
      const parsed = makeStatement([{ 'Saída(R$)': '100,00', 'Entrada(R$)': '' }]);
      const { transactions } = normalize(parsed, 'statement', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].amount).toBe(-100);
      expect(transactions[0].type).toBe('debit');
    });

    it('deve calcular amount positivo para entrada', () => {
      const parsed = makeStatement([{ 'Entrada(R$)': '500,00', 'Saída(R$)': '' }]);
      const { transactions } = normalize(parsed, 'statement', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].amount).toBe(500);
      expect(transactions[0].type).toBe('credit');
    });

    it('deve preencher importFileId', () => {
      const parsed = makeStatement([{}]);
      const { transactions } = normalize(parsed, 'statement', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].importFileId).toBe(IMPORT_FILE_ID);
    });

    it('deve preencher balance com saldo do dia', () => {
      const parsed = makeStatement([{ 'Saldo do Dia(R$)': '4900,00' }]);
      const { transactions } = normalize(parsed, 'statement', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].balance).toBe(4900);
    });
  });

  describe('normalização de linha de fatura', () => {
    it('deve produzir transação com source invoice', () => {
      const parsed = makeInvoice([{}]);
      const { transactions } = normalize(parsed, 'invoice', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].source).toBe('invoice');
    });

    it('deve preencher cardLast4', () => {
      const parsed = makeInvoice([{ 'Final do Cartão': '7698' }]);
      const { transactions } = normalize(parsed, 'invoice', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].cardLast4).toBe('7698');
    });

    it('deve definir type debit para valor positivo', () => {
      const parsed = makeInvoice([{ 'Valor (em R$)': '200,00' }]);
      const { transactions } = normalize(parsed, 'invoice', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].type).toBe('debit');
      expect(transactions[0].amount).toBe(200);
    });

    it('deve definir type credit para valor negativo (estorno)', () => {
      const parsed = makeInvoice([{ 'Valor (em R$)': '-50,00' }]);
      const { transactions } = normalize(parsed, 'invoice', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].type).toBe('credit');
      expect(transactions[0].amount).toBe(-50);
    });

    it('deve parsear parcela Única como 1/1', () => {
      const parsed = makeInvoice([{ 'Parcela': 'Única' }]);
      const { transactions } = normalize(parsed, 'invoice', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].installmentCurrent).toBe(1);
      expect(transactions[0].installmentTotal).toBe(1);
    });

    it('deve parsear parcela N/T corretamente', () => {
      const parsed = makeInvoice([{ 'Parcela': '3/12' }]);
      const { transactions } = normalize(parsed, 'invoice', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].installmentCurrent).toBe(3);
      expect(transactions[0].installmentTotal).toBe(12);
    });

    it('deve gerar aviso e pular linha com parcela inválida', () => {
      const parsed = makeInvoice([{ 'Parcela': 'INVALIDO' }]);
      const { transactions, warnings } = normalize(parsed, 'invoice', NO_RULES, IMPORT_FILE_ID);
      expect(transactions).toHaveLength(0);
      expect(warnings.some((w) => w.message.includes('parcela inválido'))).toBe(true);
    });
  });

  describe('transação USD', () => {
    it('deve preencher amountUsd e exchangeRate quando valor USD > 0', () => {
      const parsed = makeInvoice([{
        'Valor (em US$)': '25,00',
        'Cotação (em R$)': '5,8500',
        'Valor (em R$)': '146,25',
      }]);
      const { transactions } = normalize(parsed, 'invoice', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].amountUsd).toBe(25);
      expect(transactions[0].exchangeRate).toBe(5.85);
    });

    it('deve deixar amountUsd undefined quando valor USD é zero', () => {
      const parsed = makeInvoice([{ 'Valor (em US$)': '0,00' }]);
      const { transactions } = normalize(parsed, 'invoice', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].amountUsd).toBeUndefined();
    });
  });

  describe('marcação isInvoicePayment', () => {
    it('deve marcar isInvoicePayment=true para título PGTO FAT CARTAO C6', () => {
      const parsed = makeStatement([{ 'Título': 'PGTO FAT CARTAO C6', 'Saída(R$)': '1500,00' }]);
      const { transactions } = normalize(parsed, 'statement', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].isInvoicePayment).toBe(true);
    });

    it('deve manter isInvoicePayment=false para outros títulos', () => {
      const parsed = makeStatement([{ 'Título': 'Pix enviado', 'Saída(R$)': '100,00' }]);
      const { transactions } = normalize(parsed, 'statement', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].isInvoicePayment).toBe(false);
    });
  });

  describe('aplicação de regras de categorização', () => {
    const rules: CategoryRule[] = [
      { pattern: 'C6TAG PEDAGIO', matchType: 'prefix', categoryName: 'Transporte/Pedágio', priority: 100 },
      { pattern: 'Pix enviado', matchType: 'prefix', categoryName: 'Transferência/Pix', priority: 50 },
      { pattern: 'Boleto', matchType: 'exact', categoryName: 'Pagamento/Boleto', priority: 50 },
      { pattern: 'mercado', matchType: 'contains', categoryName: 'Supermercado', priority: 30 },
    ];

    it('deve aplicar regra prefix corretamente', () => {
      const parsed = makeStatement([{ 'Título': 'C6TAG PEDAGIO SP-021' }]);
      const { transactions } = normalize(parsed, 'statement', rules, IMPORT_FILE_ID);
      expect(transactions[0].categoryAuto).toBe('Transporte/Pedágio');
    });

    it('deve aplicar regra exact corretamente', () => {
      const parsed = makeStatement([{ 'Título': 'Boleto' }]);
      const { transactions } = normalize(parsed, 'statement', rules, IMPORT_FILE_ID);
      expect(transactions[0].categoryAuto).toBe('Pagamento/Boleto');
    });

    it('deve aplicar regra contains corretamente', () => {
      const parsed = makeStatement([{ 'Título': 'Supermercado Mercado Extra' }]);
      const { transactions } = normalize(parsed, 'statement', rules, IMPORT_FILE_ID);
      expect(transactions[0].categoryAuto).toBe('Supermercado');
    });

    it('deve aplicar regra de maior prioridade primeiro', () => {
      const overlappingRules: CategoryRule[] = [
        { pattern: 'Pix', matchType: 'prefix', categoryName: 'Baixa Prioridade', priority: 10 },
        { pattern: 'Pix enviado', matchType: 'prefix', categoryName: 'Alta Prioridade', priority: 100 },
      ];
      const parsed = makeStatement([{ 'Título': 'Pix enviado para João' }]);
      const { transactions } = normalize(parsed, 'statement', overlappingRules, IMPORT_FILE_ID);
      expect(transactions[0].categoryAuto).toBe('Alta Prioridade');
    });
  });

  describe('fallback Sem Categoria', () => {
    it('deve atribuir "Sem Categoria" quando nenhuma regra corresponde', () => {
      const rules: CategoryRule[] = [
        { pattern: 'C6TAG', matchType: 'prefix', categoryName: 'Transporte', priority: 100 },
      ];
      const parsed = makeStatement([{ 'Título': 'Compra desconhecida' }]);
      const { transactions } = normalize(parsed, 'statement', rules, IMPORT_FILE_ID);
      expect(transactions[0].categoryAuto).toBe('Sem Categoria');
    });

    it('deve atribuir "Sem Categoria" quando não há regras', () => {
      const parsed = makeStatement([{ 'Título': 'Qualquer título' }]);
      const { transactions } = normalize(parsed, 'statement', NO_RULES, IMPORT_FILE_ID);
      expect(transactions[0].categoryAuto).toBe('Sem Categoria');
    });
  });
});
