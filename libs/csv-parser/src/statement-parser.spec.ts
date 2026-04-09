import { parseStatement } from './statement-parser';

const FULL_STATEMENT = `Extrato de Conta Corrente
Agência,1
Conta,8379750
Período,01/01/2025,31/01/2025
Data de Geração,15/02/2025
Data Lançamento,Data Contábil,Título,Descrição,Entrada(R$),Saída(R$),Saldo do Dia(R$)
10/01/2025,10/01/2025,Pix enviado,Pagamento João,,100,00,4900,00
15/01/2025,15/01/2025,Pix recebido,Salário,5000,00,,9900,00
`;

const NO_METADATA_STATEMENT = `Data Lançamento,Data Contábil,Título,Descrição,Entrada(R$),Saída(R$),Saldo do Dia(R$)
10/01/2025,10/01/2025,Pix enviado,Pagamento João,,100,00,4900,00
`;

const MULTI_ROW_STATEMENT = `Agência,1
Conta,8379750
Período,01/01/2025,31/01/2025
Data Lançamento,Data Contábil,Título,Descrição,Entrada(R$),Saída(R$),Saldo do Dia(R$)
01/01/2025,01/01/2025,Pix enviado,Desc 1,,50,00,950,00
02/01/2025,02/01/2025,Pix recebido,Desc 2,200,00,,1150,00
03/01/2025,03/01/2025,Boleto,Desc 3,,300,00,850,00
`;

describe('parseStatement', () => {
  describe('parsing com metadados completos', () => {
    it('deve extrair agência corretamente', () => {
      const { data } = parseStatement(FULL_STATEMENT);
      expect(data.metadata.agency).toBe('1');
    });

    it('deve extrair conta corretamente', () => {
      const { data } = parseStatement(FULL_STATEMENT);
      expect(data.metadata.account).toBe('8379750');
    });

    it('deve extrair período corretamente', () => {
      const { data } = parseStatement(FULL_STATEMENT);
      expect(data.metadata.periodStart).toBe('01/01/2025');
      expect(data.metadata.periodEnd).toBe('31/01/2025');
    });

    it('deve parsear linhas de dados após o cabeçalho', () => {
      const { data } = parseStatement(FULL_STATEMENT);
      expect(data.rows).toHaveLength(2);
    });

    it('deve preencher campos da linha corretamente', () => {
      const { data } = parseStatement(FULL_STATEMENT);
      const row = data.rows[0];
      expect(row['Data Lançamento']).toBe('10/01/2025');
      expect(row['Título']).toBe('Pix enviado');
      expect(row['Descrição']).toBe('Pagamento João');
    });
  });

  describe('metadados ausentes', () => {
    it('deve gerar avisos quando metadados estão ausentes', () => {
      const { warnings } = parseStatement(NO_METADATA_STATEMENT);
      expect(warnings.length).toBeGreaterThan(0);
    });

    it('deve prosseguir e parsear linhas mesmo sem metadados', () => {
      const { data } = parseStatement(NO_METADATA_STATEMENT);
      expect(data.rows).toHaveLength(1);
    });

    it('deve registrar aviso de agência ausente', () => {
      const { warnings } = parseStatement(NO_METADATA_STATEMENT);
      expect(warnings.some((w) => w.message.includes('agência'))).toBe(true);
    });
  });

  describe('múltiplas linhas de dados', () => {
    it('deve parsear todas as linhas corretamente', () => {
      const { data } = parseStatement(MULTI_ROW_STATEMENT);
      expect(data.rows).toHaveLength(3);
    });

    it('deve preservar os valores de cada linha', () => {
      const { data } = parseStatement(MULTI_ROW_STATEMENT);
      expect(data.rows[0]['Data Lançamento']).toBe('01/01/2025');
      expect(data.rows[1]['Data Lançamento']).toBe('02/01/2025');
      expect(data.rows[2]['Data Lançamento']).toBe('03/01/2025');
    });

    it('deve preservar campos de entrada e saída', () => {
      const { data } = parseStatement(MULTI_ROW_STATEMENT);
      expect(data.rows[0]['Saída(R$)']).toBe('50,00');
      expect(data.rows[1]['Entrada(R$)']).toBe('200,00');
    });
  });
});
