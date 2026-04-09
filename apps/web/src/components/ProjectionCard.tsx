import { useState, useEffect } from 'react';
import type { ProjectionDto, FutureCommitmentsDto } from '@c6/shared';
import { getProjection, getFutureCommitments } from '../services/analytics.service';

// ─── Utilitários ─────────────────────────────────────────────────────────────

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// ─── Subcomponentes internos ──────────────────────────────────────────────────

function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center h-32 text-gray-400 text-sm">
      Carregando…
    </div>
  );
}

function ErrorMessage({ message }: { message: string }) {
  return (
    <div className="flex items-center justify-center h-32 text-red-500 text-sm">
      {message}
    </div>
  );
}

interface ProgressBarProps {
  percent: number;
  alert: boolean;
}

function ProgressBar({ percent, alert }: ProgressBarProps) {
  const clamped = Math.min(percent, 100);
  const colorClass = alert
    ? 'bg-red-500'
    : percent >= 70
    ? 'bg-orange-400'
    : 'bg-blue-500';

  return (
    <div className="w-full bg-gray-100 rounded-full h-2">
      <div
        className={`h-2 rounded-full transition-all ${colorClass}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

interface SourceRowProps {
  label: string;
  projected: number;
  realized: number;
}

function SourceRow({ label, projected, realized }: SourceRowProps) {
  return (
    <div className="text-xs text-gray-500 space-y-0.5">
      <p className="font-medium text-gray-600">{label}</p>
      <div className="flex justify-between pl-2">
        <span>Projetado</span>
        <span className="font-medium text-gray-700">{formatBRL(projected)}</span>
      </div>
      <div className="flex justify-between pl-2">
        <span>Realizado</span>
        <span className="font-medium text-gray-700">{formatBRL(realized)}</span>
      </div>
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────

function currentYearMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * ProjectionCard — exibe a projeção de gastos do mês corrente.
 *
 * Componente autocontido: busca seus próprios dados via getProjection()
 * e gerencia estado de loading/erro internamente.
 */
export default function ProjectionCard() {
  const [projection, setProjection] = useState<ProjectionDto | null>(null);
  const [futureCommitments, setFutureCommitments] = useState<FutureCommitmentsDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      setLoading(true);
      setError(null);
      try {
        const [projData, commitmentsData] = await Promise.all([
          getProjection(),
          getFutureCommitments(),
        ]);
        if (!cancelled) {
          setProjection(projData);
          setFutureCommitments(commitmentsData);
        }
      } catch {
        if (!cancelled) setError('Erro ao carregar projeção.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, []);

  // 12.4 — compromissos futuros do mês corrente
  const currentMonth = currentYearMonth();
  const currentCommitment = futureCommitments.find((fc) => fc.month === currentMonth);

  const alert = projection?.alertThresholdReached === true;

  return (
    <div
      className={[
        'bg-white rounded-xl border p-5 shadow-sm',
        alert ? 'border-red-400' : 'border-gray-200',
      ].join(' ')}
    >
      {/* Cabeçalho */}
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          Projeção do Mês
        </h3>
        {alert && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold bg-red-100 text-red-700 px-2 py-0.5 rounded-full">
            ⚠ Atenção: 90% da projeção atingido
          </span>
        )}
      </div>

      {/* Conteúdo */}
      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={error} />
      ) : projection ? (
        <div className="space-y-3">
          {/* Totais */}
          <div>
            <p className="text-2xl font-bold text-gray-800">
              {formatBRL(projection.projectedTotal)}
            </p>
            <p className="text-sm text-gray-500 mt-0.5">
              Realizado:{' '}
              <span className="font-medium text-gray-700">
                {formatBRL(projection.realizedTotal)}
              </span>
            </p>
          </div>

          {/* Barra de progresso */}
          <ProgressBar percent={projection.percentRealized} alert={alert} />

          {/* Percentual e meses de base */}
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>{projection.percentRealized.toFixed(1)}% realizado</span>
            {/* 12.2 — aviso de histórico insuficiente */}
            {projection.monthsUsed < 3 && (
              <span className="italic">
                Baseado em {projection.monthsUsed}{' '}
                {projection.monthsUsed === 1 ? 'mês' : 'meses'} de histórico
              </span>
            )}
            {projection.monthsUsed >= 3 && (
              <span>{projection.monthsUsed} meses de base</span>
            )}
          </div>

          {/* Divisor */}
          <div className="border-t border-gray-100 pt-3 space-y-2">
            {/* 12.1 — projeção por fonte */}
            <SourceRow
              label="Cartão de crédito"
              projected={projection.bySource.invoice.projected}
              realized={projection.bySource.invoice.realized}
            />
            <SourceRow
              label="Conta corrente"
              projected={projection.bySource.statement.projected}
              realized={projection.bySource.statement.realized}
            />
          </div>

          {/* 12.4 — compromissos futuros de parcelas */}
          {currentCommitment && (
            <div className="border-t border-gray-100 pt-3">
              <p className="text-xs font-medium text-gray-600 mb-1">
                Compromissos futuros (parcelas)
              </p>
              <div className="flex justify-between text-xs text-gray-500">
                <span>Total comprometido</span>
                <span className="font-semibold text-orange-600">
                  {formatBRL(currentCommitment.total)}
                </span>
              </div>
              {currentCommitment.byCard.length > 0 && (
                <ul className="mt-1 space-y-0.5 pl-2">
                  {currentCommitment.byCard.map((bc) => (
                    <li key={bc.cardLast4} className="flex justify-between text-xs text-gray-400">
                      <span>Cartão {bc.cardLast4}</span>
                      <span className="font-medium text-gray-600">{formatBRL(bc.total)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm text-gray-400">Sem dados</p>
      )}
    </div>
  );
}
