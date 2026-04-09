export interface ImportSummary {
  importFileId: string;
  type: 'statement' | 'invoice';
  totalRows: number;
  duplicates: number;
  warnings: string[];
}
