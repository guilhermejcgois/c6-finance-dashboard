export type FileType = 'statement' | 'invoice' | 'unknown';

export interface DetectionResult {
  type: FileType;
  message?: string;
}

const STATEMENT_COLUMNS = [
  'Data Lançamento',
  'Data Contábil',
  'Título',
  'Descrição',
  'Entrada(R$)',
  'Saída(R$)',
  'Saldo do Dia(R$)',
];

const INVOICE_COLUMNS = [
  'Data de Compra',
  'Nome no Cartão',
  'Final do Cartão',
  'Categoria',
  'Descrição',
  'Parcela',
  'Valor (em US$)',
  'Cotação (em R$)',
  'Valor (em R$)',
];

export function detectFileType(content: string): DetectionResult {
  const lines = content.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);

  // Tenta detectar fatura: separador ponto-e-vírgula, colunas na primeira linha
  const firstLine = lines[0] ?? '';
  if (firstLine.includes(';')) {
    const cols = firstLine.split(';').map((c) => c.trim());
    const missing = INVOICE_COLUMNS.find((col) => !cols.includes(col));
    if (!missing) {
      return { type: 'invoice' };
    }
    return {
      type: 'unknown',
      message: `Arquivo não reconhecido como fatura: coluna ausente "${missing}"`,
    };
  }

  // Tenta detectar extrato: separador vírgula, busca linha com 'Data Lançamento'
  const headerLine = lines.find((line) => {
    const cols = line.split(',').map((c) => c.trim());
    return cols[0] === 'Data Lançamento';
  });

  if (headerLine) {
    const cols = headerLine.split(',').map((c) => c.trim());
    const missing = STATEMENT_COLUMNS.find((col) => !cols.includes(col));
    if (!missing) {
      return { type: 'statement' };
    }
    return {
      type: 'unknown',
      message: `Arquivo não reconhecido como extrato: coluna ausente "${missing}"`,
    };
  }

  return {
    type: 'unknown',
    message: 'Formato não reconhecido: separador ou colunas esperadas não encontrados',
  };
}
