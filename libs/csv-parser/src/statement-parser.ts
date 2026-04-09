import { ParsedStatement, ParseWarning, RawStatementRow } from './types';

const STATEMENT_COLUMNS: (keyof RawStatementRow)[] = [
  'Data Lançamento',
  'Data Contábil',
  'Título',
  'Descrição',
  'Entrada(R$)',
  'Saída(R$)',
  'Saldo do Dia(R$)',
];

function parseCsvLine(line: string, separator = ','): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === separator && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseStatement(content: string): { data: ParsedStatement; warnings: ParseWarning[] } {
  const lines = content.split('\n');
  const warnings: ParseWarning[] = [];

  const metadata: ParsedStatement['metadata'] = {};

  // Extrai metadados do cabeçalho
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const lower = trimmed.toLowerCase();

    if (lower.includes('agência') || lower.includes('agencia')) {
      const parts = parseCsvLine(trimmed);
      const value = parts.find((p) => p && !/agên|agenc/i.test(p));
      if (value) metadata.agency = value;
    } else if (lower.includes('conta')) {
      const parts = parseCsvLine(trimmed);
      const value = parts.find((p) => p && !/conta/i.test(p));
      if (value) metadata.account = value;
    } else if (lower.includes('período') || lower.includes('periodo')) {
      const parts = parseCsvLine(trimmed);
      // Formato esperado: "Período,DD/MM/YYYY,DD/MM/YYYY" ou similar
      const dates = parts.filter((p) => /\d{2}\/\d{2}\/\d{4}/.test(p));
      if (dates.length >= 2) {
        metadata.periodStart = dates[0];
        metadata.periodEnd = dates[1];
      } else if (dates.length === 1) {
        metadata.periodStart = dates[0];
      }
    } else if (lower.includes('data de geração') || lower.includes('data de geracao') || lower.includes('geração') || lower.includes('geracao')) {
      const parts = parseCsvLine(trimmed);
      const value = parts.find((p) => /\d{2}\/\d{2}\/\d{4}/.test(p));
      if (value) metadata.generatedAt = value;
    }
  }

  // Registra avisos para metadados ausentes
  if (!metadata.agency) warnings.push({ message: 'Metadado ausente: agência' });
  if (!metadata.account) warnings.push({ message: 'Metadado ausente: conta' });
  if (!metadata.periodStart || !metadata.periodEnd) {
    warnings.push({ message: 'Metadado ausente: período' });
  }

  // Encontra a linha de cabeçalho das colunas
  let headerLineIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols[0]?.trim() === 'Data Lançamento') {
      headerLineIndex = i;
      break;
    }
  }

  if (headerLineIndex === -1) {
    warnings.push({ message: 'Linha de cabeçalho das colunas não encontrada' });
    return { data: { metadata, rows: [], warnings }, warnings };
  }

  const headerCols = parseCsvLine(lines[headerLineIndex]).map((c) => c.trim());
  const rows: RawStatementRow[] = [];

  for (let i = headerLineIndex + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const values = parseCsvLine(line);
    if (values.length < STATEMENT_COLUMNS.length) continue;

    const row = {} as RawStatementRow;
    for (let j = 0; j < headerCols.length; j++) {
      const col = headerCols[j] as keyof RawStatementRow;
      if (STATEMENT_COLUMNS.includes(col)) {
        row[col] = values[j] ?? '';
      }
    }
    rows.push(row);
  }

  return { data: { metadata, rows, warnings }, warnings };
}
