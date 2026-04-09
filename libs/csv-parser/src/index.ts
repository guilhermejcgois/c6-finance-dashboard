export { detectFileType } from './detector';
export type { DetectionResult, FileType } from './detector';

export { parseStatement } from './statement-parser';
export { parseInvoice } from './invoice-parser';
export { normalize } from './normalizer';

export type {
  ParsedStatement,
  ParsedInvoice,
  ParseWarning,
  RawStatementRow,
  RawInvoiceRow,
  NormalizedTransaction,
  CategoryRule,
} from './types';
