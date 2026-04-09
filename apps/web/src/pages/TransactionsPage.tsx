import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { TransactionDto, TransactionListResponse } from '@c6/shared';
import { getTransactions, updateTransactionCategory } from '../services/transactions.service';

// ─── Constantes ──────────────────────────────────────────────────────────────

const PAGE_SIZE = 50;

const CARD_OPTIONS = [
  { value: '', label: 'Todos' },
  { value: '7092', label: '7092' },
  { value: '7698', label: '7698' },
  { value: 'statement', label: 'Conta Corrente' },
];

const TYPE_OPTIONS = [
  { value: '', label: 'Todos' },
  { value: 'credit', label: 'Entrada' },
  { value: 'debit', label: 'Saída' },
];

// ─── Utilitários ──────────────────────────────────────────────────────────────

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatUSD(amountUsd: number, exchangeRate: number): string {
  const usd = amountUsd.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const rate = exchangeRate.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `USD ${usd} (R$ ${rate}/USD)`;
}

function formatDate(dateStr: string): string {
  const [year, month, day] = dateStr.split('-');
  return `${day}/${month}/${year}`;
}

// ─── Subcomponentes ───────────────────────────────────────────────────────────

function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center py-16 text-gray-400 text-sm">
      Carregando…
    </div>
  );
}

function ErrorMessage({ message }: { message: string }) {
  return (
    <div className="flex items-center justify-center py-16 text-red-500 text-sm">
      {message}
    </div>
  );
}

// ─── Célula de categoria editável ─────────────────────────────────────────────

interface CategoryCellProps {
  transactionId: string;
  category: string;
  onUpdated: (id: string, newCategory: string) => void;
}

function CategoryCell({ transactionId, category, onUpdated }: CategoryCellProps) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(category);
  const [status, setStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  // Sincroniza quando a prop muda (ex: após atualização externa)
  useEffect(() => {
    setValue(category);
  }, [category]);

  const handleSave = useCallback(async () => {
    const trimmed = value.trim();
    if (!trimmed || trimmed === category) {
      setEditing(false);
      setValue(category);
      return;
    }

    setStatus('saving');
    try {
      await updateTransactionCategory(transactionId, trimmed);
      setStatus('success');
      onUpdated(transactionId, trimmed);
      setTimeout(() => setStatus('idle'), 1500);
    } catch {
      setStatus('error');
      setTimeout(() => {
        setStatus('idle');
        setValue(category);
      }, 2000);
    } finally {
      setEditing(false);
    }
  }, [value, category, transactionId, onUpdated]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleSave();
    if (e.key === 'Escape') {
      setEditing(false);
      setValue(category);
    }
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        value={value}
        title="Editar categoria"
        placeholder="Nome da categoria"
        onChange={(e) => setValue(e.target.value)}
        onBlur={handleSave}
        onKeyDown={handleKeyDown}
        className="w-full border border-blue-400 rounded px-1.5 py-0.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
        disabled={status === 'saving'}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      title="Clique para editar a categoria"
      className={[
        'text-left w-full px-1.5 py-0.5 rounded text-sm transition-colors',
        status === 'success'
          ? 'bg-green-100 text-green-700'
          : status === 'error'
          ? 'bg-red-100 text-red-700'
          : 'hover:bg-gray-100 text-gray-700',
      ].join(' ')}
    >
      {status === 'success' ? '✓ ' : status === 'error' ? '✗ ' : ''}
      {value || <span className="text-gray-400 italic">Sem Categoria</span>}
    </button>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────

export default function TransactionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  // ── Filtros (sincronizados com a URL) ──────────────────────────────────
  const [from, setFrom] = useState(() => searchParams.get('from') ?? '');
  const [to, setTo] = useState(() => searchParams.get('to') ?? '');
  const [category, setCategory] = useState(() => searchParams.get('category') ?? '');
  const [card, setCard] = useState(() => searchParams.get('card') ?? '');
  const [type, setType] = useState(() => searchParams.get('type') ?? '');
  const [page, setPage] = useState(1);

  // ── Dados ──────────────────────────────────────────────────────────────
  const [result, setResult] = useState<TransactionListResponse | null>(null);
  const [transactions, setTransactions] = useState<TransactionDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Sincroniza filtros na URL ──────────────────────────────────────────
  useEffect(() => {
    const params: Record<string, string> = {};
    if (from) params['from'] = from;
    if (to) params['to'] = to;
    if (category) params['category'] = category;
    if (card) params['card'] = card;
    if (type) params['type'] = type;
    setSearchParams(params, { replace: true });
  }, [from, to, category, card, type, setSearchParams]);

  // ── Busca de dados ─────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Para o filtro de cartão "statement", usamos source=statement
      const isStatement = card === 'statement';
      const data = await getTransactions({
        from: from || undefined,
        to: to || undefined,
        category: category || undefined,
        card: isStatement ? undefined : card || undefined,
        source: isStatement ? 'statement' : undefined,
        type: type || undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      setResult(data);
      setTransactions(data.data);
    } catch {
      setError('Erro ao carregar transações. Verifique a conexão com a API.');
    } finally {
      setLoading(false);
    }
  }, [from, to, category, card, type, page]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Reseta para página 1 quando filtros mudam
  const handleFilterChange = useCallback(() => {
    setPage(1);
  }, []);

  // ── Atualização inline de categoria ───────────────────────────────────
  const handleCategoryUpdated = useCallback((id: string, newCategory: string) => {
    setTransactions((prev) =>
      prev.map((t) => (t.id === id ? { ...t, effectiveCategory: newCategory } : t))
    );
  }, []);

  // ── Paginação ──────────────────────────────────────────────────────────
  const totalPages = result ? Math.ceil(result.total / PAGE_SIZE) : 1;

  // ── Render ─────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-semibold text-gray-900">Transações</h2>

      {/* ── Filtros ── */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">

          {/* Período: de */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="filter-from"
              className="text-xs font-medium text-gray-500 uppercase tracking-wide"
            >
              De
            </label>
            <input
              id="filter-from"
              type="date"
              value={from}
              onChange={(e) => { setFrom(e.target.value); handleFilterChange(); }}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Período: até */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="filter-to"
              className="text-xs font-medium text-gray-500 uppercase tracking-wide"
            >
              Até
            </label>
            <input
              id="filter-to"
              type="date"
              value={to}
              onChange={(e) => { setTo(e.target.value); handleFilterChange(); }}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Categoria */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="filter-category"
              className="text-xs font-medium text-gray-500 uppercase tracking-wide"
            >
              Categoria
            </label>
            <input
              id="filter-category"
              type="text"
              placeholder="Filtrar por categoria…"
              value={category}
              onChange={(e) => { setCategory(e.target.value); handleFilterChange(); }}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Cartão */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="filter-card"
              className="text-xs font-medium text-gray-500 uppercase tracking-wide"
            >
              Cartão
            </label>
            <select
              id="filter-card"
              value={card}
              onChange={(e) => { setCard(e.target.value); handleFilterChange(); }}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            >
              {CARD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Tipo */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="filter-type"
              className="text-xs font-medium text-gray-500 uppercase tracking-wide"
            >
              Tipo
            </label>
            <select
              id="filter-type"
              value={type}
              onChange={(e) => { setType(e.target.value); handleFilterChange(); }}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            >
              {TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Botão limpar filtros */}
        {(from || to || category || card || type) && (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setFrom('');
                setTo('');
                setCategory('');
                setCard('');
                setType('');
                setPage(1);
              }}
              className="text-xs text-gray-500 hover:text-gray-700 underline"
            >
              Limpar filtros
            </button>
          </div>
        )}
      </div>

      {/* ── Tabela ── */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">

        {/* Cabeçalho com total */}
        {result && !loading && (
          <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
            <span className="text-sm text-gray-500">
              {result.total === 0
                ? 'Nenhuma transação encontrada'
                : `${result.total} transaç${result.total === 1 ? 'ão' : 'ões'} encontrada${result.total === 1 ? '' : 's'}`}
            </span>
            {result.total > 0 && (
              <span className="text-xs text-gray-400">
                Página {page} de {totalPages}
              </span>
            )}
          </div>
        )}

        {loading ? (
          <LoadingSpinner />
        ) : error ? (
          <ErrorMessage message={error} />
        ) : transactions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-gray-400">
            <p className="text-sm">Nenhuma transação encontrada para os filtros selecionados.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="text-left px-4 py-3 font-semibold text-gray-600 whitespace-nowrap">
                    Data
                  </th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-600">
                    Descrição
                  </th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-600">
                    Categoria
                  </th>
                  <th className="text-right px-4 py-3 font-semibold text-gray-600 whitespace-nowrap">
                    Valor
                  </th>
                  <th className="text-center px-4 py-3 font-semibold text-gray-600 whitespace-nowrap">
                    Tipo
                  </th>
                  <th className="text-center px-4 py-3 font-semibold text-gray-600 whitespace-nowrap">
                    Cartão
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {transactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className={[
                      'hover:bg-gray-50 transition-colors',
                      tx.isDuplicate ? 'opacity-50' : '',
                    ].join(' ')}
                  >
                    {/* Data */}
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                      {formatDate(tx.date)}
                    </td>

                    {/* Descrição */}
                    <td className="px-4 py-3 text-gray-800 max-w-xs">
                      <div className="truncate" title={tx.description}>
                        {tx.description}
                      </div>
                      {tx.installmentCurrent != null && tx.installmentTotal != null && (
                        <span className="text-xs text-gray-400">
                          Parcela {tx.installmentCurrent}/{tx.installmentTotal}
                        </span>
                      )}
                    </td>

                    {/* Categoria (editável) */}
                    <td className="px-4 py-3 min-w-[140px]">
                      <CategoryCell
                        transactionId={tx.id}
                        category={tx.effectiveCategory}
                        onUpdated={handleCategoryUpdated}
                      />
                    </td>

                    {/* Valor */}
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <span
                        className={
                          tx.type === 'credit' ? 'text-green-600 font-medium' : 'text-gray-800'
                        }
                      >
                        {tx.type === 'credit' ? '+' : ''}
                        {formatBRL(Math.abs(tx.amount))}
                      </span>
                      {tx.amountUsd != null && tx.exchangeRate != null && (
                        <div className="text-xs text-gray-400 mt-0.5">
                          {formatUSD(tx.amountUsd, tx.exchangeRate)}
                        </div>
                      )}
                    </td>

                    {/* Tipo */}
                    <td className="px-4 py-3 text-center">
                      <span
                        className={[
                          'inline-block px-2 py-0.5 rounded-full text-xs font-medium',
                          tx.type === 'credit'
                            ? 'bg-green-100 text-green-700'
                            : 'bg-red-100 text-red-700',
                        ].join(' ')}
                      >
                        {tx.type === 'credit' ? 'Entrada' : 'Saída'}
                      </span>
                    </td>

                    {/* Cartão */}
                    <td className="px-4 py-3 text-center text-gray-500 whitespace-nowrap">
                      {tx.source === 'statement' ? (
                        <span className="text-xs text-blue-600 font-medium">Conta</span>
                      ) : tx.cardLast4 ? (
                        <span className="text-xs">{tx.cardLast4}</span>
                      ) : (
                        <span className="text-xs text-gray-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ── Paginação ── */}
        {!loading && !error && totalPages > 1 && (
          <div className="px-5 py-4 border-t border-gray-100 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              ← Anterior
            </button>

            <span className="text-sm text-gray-500">
              Página <span className="font-semibold text-gray-800">{page}</span> de{' '}
              <span className="font-semibold text-gray-800">{totalPages}</span>
            </span>

            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Próximo →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
