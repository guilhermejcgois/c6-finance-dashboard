export type ImportFileType = 'statement' | 'invoice';

export interface ImportFile {
  id: string;
  filename: string;
  type: ImportFileType;
  sourceHash: string;
  uploadedAt: string;
}

export interface ImportResult {
  importFileId: string;
  type: ImportFileType;
  totalRows: number;
  duplicates: number;
  warnings: string[];
}

// DTO retornado pela API REST para o frontend
export interface ImportSummary {
  importFileId: string;
  type: ImportFileType;
  totalRows: number;
  duplicates: number;
  warnings: string[];
}
