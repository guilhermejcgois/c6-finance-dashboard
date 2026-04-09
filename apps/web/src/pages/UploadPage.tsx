import { useState, useCallback, useRef } from 'react';
import type { ImportSummary } from '@c6/shared';
import { uploadCsv } from '../services/imports.service';

type UploadState =
  | { status: 'idle' }
  | { status: 'selected'; file: File }
  | { status: 'loading' }
  | { status: 'success'; summary: ImportSummary }
  | { status: 'error'; message: string };

const ERROR_MESSAGES: Record<number, string> = {
  409: 'Este arquivo já foi importado anteriormente.',
};

function getErrorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'status' in err) {
    const { status, message } = err as { status: number; message?: string };
    if (status === 409) return ERROR_MESSAGES[409];
    if (status === 422 && message) return message;
  }
  return 'Ocorreu um erro ao importar o arquivo. Tente novamente.';
}

function isValidCsv(file: File): boolean {
  return file.name.toLowerCase().endsWith('.csv');
}

export default function UploadPage() {
  const [state, setState] = useState<UploadState>({ status: 'idle' });
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectFile = useCallback((file: File) => {
    if (!isValidCsv(file)) {
      setState({ status: 'error', message: 'Apenas arquivos .csv são aceitos.' });
      return;
    }
    setState({ status: 'selected', file });
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) selectFile(file);
    },
    [selectFile],
  );

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) selectFile(file);
      // reset para permitir selecionar o mesmo arquivo novamente
      e.target.value = '';
    },
    [selectFile],
  );

  const handleImport = useCallback(async () => {
    if (state.status !== 'selected') return;
    const { file } = state;
    setState({ status: 'loading' });
    try {
      const summary = await uploadCsv(file);
      setState({ status: 'success', summary });
    } catch (err) {
      setState({ status: 'error', message: getErrorMessage(err) });
    }
  }, [state]);

  const handleReset = useCallback(() => {
    setState({ status: 'idle' });
  }, []);

  return (
    <div className="max-w-xl mx-auto mt-10 px-4">
      <h1 className="text-2xl font-semibold text-gray-800 mb-6">Importar CSV</h1>

      {/* Área de drag-and-drop */}
      {(state.status === 'idle' || state.status === 'selected' || state.status === 'error') && (
        <>
          <input
            ref={inputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={handleInputChange}
            aria-label="Selecionar arquivo CSV"
          />
          <div
            role="button"
            tabIndex={0}
            aria-label="Área de upload. Arraste um arquivo CSV ou clique para selecionar."
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={[
              'flex flex-col items-center justify-center gap-3 border-2 border-dashed rounded-xl p-10 cursor-pointer transition-colors',
              isDragging
                ? 'border-blue-500 bg-blue-50'
                : 'border-gray-300 bg-gray-50 hover:border-blue-400 hover:bg-blue-50',
            ].join(' ')}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-10 w-10 text-gray-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.5}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
              />
            </svg>
            <p className="text-sm text-gray-600 text-center">
              Arraste um arquivo <span className="font-medium">.csv</span> aqui ou{' '}
              <span className="text-blue-600 underline">clique para selecionar</span>
            </p>
          </div>

          {/* Nome do arquivo selecionado */}
          {state.status === 'selected' && (
            <div className="mt-4 flex items-center gap-2 text-sm text-gray-700 bg-gray-100 rounded-lg px-4 py-2">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-4 w-4 text-green-500 shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              <span className="truncate">{state.file.name}</span>
            </div>
          )}

          {/* Mensagem de erro */}
          {state.status === 'error' && (
            <div
              role="alert"
              className="mt-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3"
            >
              {state.message}
            </div>
          )}

          {/* Botão importar */}
          <button
            onClick={handleImport}
            disabled={state.status !== 'selected'}
            className="mt-5 w-full py-2.5 px-4 rounded-lg text-sm font-medium transition-colors
              bg-blue-600 text-white hover:bg-blue-700
              disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed"
          >
            Importar
          </button>
        </>
      )}

      {/* Estado de carregamento */}
      {state.status === 'loading' && (
        <div className="flex flex-col items-center gap-4 py-12 text-gray-600">
          <svg
            className="animate-spin h-8 w-8 text-blue-500"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
          <p className="text-sm">Importando...</p>
        </div>
      )}

      {/* Resultado do upload */}
      {state.status === 'success' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-green-200 bg-green-50 p-6">
            <h2 className="text-base font-semibold text-green-800 mb-4">Importação concluída</h2>
            <dl className="space-y-2 text-sm text-gray-700">
              <div className="flex justify-between">
                <dt>Transações importadas</dt>
                <dd className="font-medium">{state.summary.totalRows}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Duplicatas ignoradas</dt>
                <dd className="font-medium">{state.summary.duplicates}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Tipo de arquivo</dt>
                <dd className="font-medium capitalize">{state.summary.type}</dd>
              </div>
            </dl>

            {state.summary.warnings.length > 0 && (
              <div className="mt-4">
                <p className="text-sm font-medium text-yellow-700 mb-1">Avisos</p>
                <ul className="list-disc list-inside space-y-1 text-sm text-yellow-700">
                  {state.summary.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <button
            onClick={handleReset}
            className="w-full py-2.5 px-4 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50 transition-colors"
          >
            Importar outro arquivo
          </button>
        </div>
      )}
    </div>
  );
}
