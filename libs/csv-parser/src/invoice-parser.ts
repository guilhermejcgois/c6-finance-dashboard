import { ParsedInvoice, ParseWarning, RawInvoiceRow } from './types';

const INVOICE_COLUMNS: (keyof RawInvoiceRow)[] = [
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

const SEPARATOR = ';';

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === SEPARATOR && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseInvoice(content: string): { data: ParsedInvoice; warnings: ParseWarning[] } {
  const lines = content.split('\n');
  const warnings: ParseWarning[] = [];

  // Encontra a primeira linha não-vazia como cabeçalho
  let headerLineIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim()) {
      headerLineIndex = i;
      break;
    }
  }

  if (headerLineIndex === -1) {
    warnings.push({ message: 'Arquivo vazio ou sem cabeçalho' });
    return { data: { rows: [], warnings }, warnings };
  }

  const headerCols = parseCsvLine(lines[headerLineIndex]).map((c) => c.trim());

  // Valida colunas obrigatórias
  for (const col of INVOICE_COLUMNS) {
    if (!headerCols.includes(col)) {
      warnings.push({ message: `Coluna obrigatória ausente: "${col}"` });
    }
  }

  const rows: RawInvoiceRow[] = [];

  for (let i = headerLineIndex + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const values = parseCsvLine(line);
    const row = {} as RawInvoiceRow;

    for (let j = 0; j < headerCols.length; j++) {
      const col = headerCols[j] as keyof RawInvoiceRow;
      if (INVOICE_COLUMNS.includes(col)) {
        row[col] = values[j] ?? '';
      }
    }

    rows.push(row);
  }

  return { data: { rows, warnings }, warnings };
}
