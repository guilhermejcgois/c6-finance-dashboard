import { parseInvoice } from './invoice-parser';

const HEADER = 'Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)';

const INVOICE_UNICA = `${HEADER}
15/01/2025;MERCADO LIVRE;7092;Compras Online;Produto X;Única;0,00;0,00;150,00
`;

const INVOICE_NT = `${HEADER}
10/01/2025;AMAZON;7698;Eletrônicos;Notebook;3/12;0,00;0,00;500,00
`;

const INVOICE_INVALID_PARCELA = `${HEADER}
10/01/2025;LOJA ABC;7092;Vestuário;Camisa;INVALIDO;0,00;0,00;80,00
`;

const INVOICE_MULTI = `${HEADER}
01/01/2025;RESTAURANTE X;7092;Alimentação;Almoço;Única;0,00;0,00;45,00
05/01/2025;NETFLIX;7698;Entretenimento;Assinatura;Única;0,00;0,00;55,90
10/01/2025;AMAZON;7092;Eletrônicos;Fone;2/6;0,00;0,00;120,00
`;

describe('parseInvoice', () => {
  describe('parsing de fatura com parcela Única', () => {
    it('deve parsear linha com parcela Única sem avisos', () => {
      const { data, warnings } = parseInvoice(INVOICE_UNICA);
      expect(data.rows).toHaveLength(1);
      expect(warnings.filter((w) => w.message.includes('parcela'))).toHaveLength(0);
    });

    it('deve preservar o campo Parcela como "Única"', () => {
      const { data } = parseInvoice(INVOICE_UNICA);
      expect(data.rows[0]['Parcela']).toBe('Única');
    });

    it('deve preservar demais campos da linha', () => {
      const { data } = parseInvoice(INVOICE_UNICA);
      const row = data.rows[0];
      expect(row['Data de Compra']).toBe('15/01/2025');
      expect(row['Nome no Cartão']).toBe('MERCADO LIVRE');
      expect(row['Final do Cartão']).toBe('7092');
      expect(row['Categoria']).toBe('Compras Online');
      expect(row['Valor (em R$)']).toBe('150,00');
    });
  });

  describe('parsing com formato N/T', () => {
    it('deve parsear linha com parcela no formato N/T', () => {
      const { data } = parseInvoice(INVOICE_NT);
      expect(data.rows).toHaveLength(1);
      expect(data.rows[0]['Parcela']).toBe('3/12');
    });

    it('deve preservar os campos corretamente', () => {
      const { data } = parseInvoice(INVOICE_NT);
      const row = data.rows[0];
      expect(row['Nome no Cartão']).toBe('AMAZON');
      expect(row['Final do Cartão']).toBe('7698');
    });
  });

  describe('formato de parcela inválido', () => {
    it('deve parsear a linha mesmo com parcela inválida (parser não valida parcela)', () => {
      // O invoice-parser apenas extrai os dados brutos; a validação de parcela é no normalizer
      const { data } = parseInvoice(INVOICE_INVALID_PARCELA);
      expect(data.rows).toHaveLength(1);
      expect(data.rows[0]['Parcela']).toBe('INVALIDO');
    });
  });

  describe('múltiplas linhas', () => {
    it('deve parsear todas as linhas', () => {
      const { data } = parseInvoice(INVOICE_MULTI);
      expect(data.rows).toHaveLength(3);
    });

    it('deve preservar dados de cada linha', () => {
      const { data } = parseInvoice(INVOICE_MULTI);
      expect(data.rows[0]['Nome no Cartão']).toBe('RESTAURANTE X');
      expect(data.rows[1]['Nome no Cartão']).toBe('NETFLIX');
      expect(data.rows[2]['Parcela']).toBe('2/6');
    });
  });

  describe('validação de colunas', () => {
    it('deve gerar aviso quando coluna obrigatória está ausente', () => {
      const incompleteHeader = 'Data de Compra;Nome no Cartão\nvalor1;valor2';
      const { warnings } = parseInvoice(incompleteHeader);
      expect(warnings.length).toBeGreaterThan(0);
      expect(warnings.some((w) => w.message.includes('Coluna obrigatória ausente'))).toBe(true);
    });
  });
});
