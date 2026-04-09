import { detectFileType } from './detector';

const STATEMENT_HEADER = 'Data Lançamento,Data Contábil,Título,Descrição,Entrada(R$),Saída(R$),Saldo do Dia(R$)';
const INVOICE_HEADER = 'Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)';

const STATEMENT_CONTENT = `Extrato de Conta Corrente
Agência,1
Conta,8379750
Período,01/01/2025,31/01/2025
${STATEMENT_HEADER}
01/01/2025,01/01/2025,Pix enviado,Pagamento João,,100,00,4900,00
`;

const INVOICE_CONTENT = `${INVOICE_HEADER}
01/01/2025;MERCADO LIVRE;7092;Compras Online;Produto X;Única;0,00;0,00;150,00
`;

describe('detectFileType', () => {
  it('deve retornar type: statement para arquivo de extrato válido', () => {
    const result = detectFileType(STATEMENT_CONTENT);
    expect(result.type).toBe('statement');
    expect(result.message).toBeUndefined();
  });

  it('deve retornar type: invoice para arquivo de fatura válida', () => {
    const result = detectFileType(INVOICE_CONTENT);
    expect(result.type).toBe('invoice');
    expect(result.message).toBeUndefined();
  });

  it('deve retornar type: unknown com mensagem para arquivo inválido', () => {
    const result = detectFileType('coluna1,coluna2,coluna3\nvalor1,valor2,valor3');
    expect(result.type).toBe('unknown');
    expect(result.message).toBeTruthy();
  });

  it('deve indicar coluna ausente na mensagem quando fatura tem colunas faltando', () => {
    const incompleteInvoice = 'Data de Compra;Nome no Cartão;Final do Cartão\nvalor1;valor2;valor3';
    const result = detectFileType(incompleteInvoice);
    expect(result.type).toBe('unknown');
    expect(result.message).toContain('coluna ausente');
  });

  it('deve retornar unknown para string vazia', () => {
    const result = detectFileType('');
    expect(result.type).toBe('unknown');
  });
});
