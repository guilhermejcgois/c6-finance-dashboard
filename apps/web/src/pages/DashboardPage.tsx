import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Highcharts from 'highcharts';
import HighchartsReact from 'highcharts-react-official';

import type {
  MonthlyTotalsDto,
  CategoryDistributionDto,
  FutureCommitmentsDto,
} from '@c6/shared';
import type { TransactionListResponse } from '@c6/shared';

import {
  getMonthlyTotals,
  getCategoryDistribution,
  getFutureCommitments,
} from '../services/analytics.service';
import { getTransactions } from '../services/transactions.service';
import ProjectionCard from '../components/ProjectionCard';

// ─── Utilitários ────────────────────────────────────────────────────────────

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function currentYearMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

// ─── Subcomponentes ─────────────────────────────────────────────────────────

interface CardProps {
  title: string;
  children: React.ReactNode;
  alert?: boolean;
}

function Card({ title, children, alert }: CardProps) {
  return (
    <div
      className={[
        'bg-white rounded-xl border p-5 shadow-sm',
        alert ? 'border-red-400' : 'border-gray-200',
      ].join(' ')}
    >
      <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">
        {title}
      </h3>
      {children}
    </div>
  );
}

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

// ─── Componente principal ────────────────────────────────────────────────────

export default function DashboardPage() {
  const navigate = useNavigate();

  // Estado dos dados
  const [monthly, setMonthly] = useState<MonthlyTotalsDto[]>([]);
  const [categories, setCategories] = useState<CategoryDistributionDto[]>([]);
  const [categories7092, setCategories7092] = useState<CategoryDistributionDto[]>([]);
  const [categories7698, setCategories7698] = useState<CategoryDistributionDto[]>([]);
  const [futureCommitments, setFutureCommitments] = useState<FutureCommitmentsDto[]>([]);
  const [latestBalance, setLatestBalance] = useState<number | null>(null);

  // Estado de loading/erro por seção
  const [loadingMonthly, setLoadingMonthly] = useState(true);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingFuture, setLoadingFuture] = useState(true);
  const [loadingBalance, setLoadingBalance] = useState(true);

  const [errorMonthly, setErrorMonthly] = useState<string | null>(null);
  const [errorCategories, setErrorCategories] = useState<string | null>(null);
  const [errorFuture, setErrorFuture] = useState<string | null>(null);
  const [errorBalance, setErrorBalance] = useState<string | null>(null);

  // Refs para os gráficos (necessário para Highcharts)
  const monthlyChartRef = useRef<HighchartsReact.RefObject>(null);
  const categoryChartRef = useRef<HighchartsReact.RefObject>(null);

  // ── Busca de dados ──────────────────────────────────────────────────────

  const fetchMonthly = useCallback(async () => {
    setLoadingMonthly(true);
    setErrorMonthly(null);
    try {
      const data = await getMonthlyTotals();
      setMonthly(data);
    } catch {
      setErrorMonthly('Erro ao carregar totais mensais.');
    } finally {
      setLoadingMonthly(false);
    }
  }, []);

  const fetchCategories = useCallback(async () => {
    setLoadingCategories(true);
    setErrorCategories(null);
    try {
      const [all, card7092, card7698] = await Promise.all([
        getCategoryDistribution(),
        getCategoryDistribution({ card: '7092' }),
        getCategoryDistribution({ card: '7698' }),
      ]);
      setCategories(all);
      setCategories7092(card7092);
      setCategories7698(card7698);
    } catch {
      setErrorCategories('Erro ao carregar distribuição por categoria.');
    } finally {
      setLoadingCategories(false);
    }
  }, []);

  const fetchFutureCommitments = useCallback(async () => {
    setLoadingFuture(true);
    setErrorFuture(null);
    try {
      const data = await getFutureCommitments();
      setFutureCommitments(data);
    } catch {
      setErrorFuture('Erro ao carregar compromissos futuros.');
    } finally {
      setLoadingFuture(false);
    }
  }, []);

  const fetchBalance = useCallback(async () => {
    setLoadingBalance(true);
    setErrorBalance(null);
    try {
      const data: TransactionListResponse = await getTransactions({
        source: 'statement',
        pageSize: 1,
      });
      const first = data.data?.[0];
      setLatestBalance(first?.balance ?? null);
    } catch {
      setErrorBalance('Erro ao carregar saldo.');
    } finally {
      setLoadingBalance(false);
    }
  }, []);

  useEffect(() => {
    fetchMonthly();
    fetchCategories();
    fetchFutureCommitments();
    fetchBalance();
  }, [fetchMonthly, fetchCategories, fetchFutureCommitments, fetchBalance]);

  // ── Opções do gráfico mensal (barras) ───────────────────────────────────

  const monthlyChartOptions: Highcharts.Options = {
    chart: { type: 'column', height: 280 },
    title: { text: undefined },
    xAxis: {
      categories: monthly.map((m) => m.month),
      labels: { style: { fontSize: '11px' } },
    },
    yAxis: {
      title: { text: 'R$' },
      labels: {
        formatter() {
          return formatBRL(this.value as number);
        },
        style: { fontSize: '11px' },
      },
    },
    tooltip: {
      formatter() {
        return `<b>${this.x}</b><br/>Saídas: ${formatBRL(this.y ?? 0)}`;
      },
    },
    legend: { enabled: false },
    series: [
      {
        type: 'column',
        name: 'Saídas',
        data: monthly.map((m) => m.totalDebit),
        color: '#3b82f6',
        cursor: 'pointer',
        point: {
          events: {
            click() {
              // month = "YYYY-MM"
              const month: string = this.category as string;
              const [year, mon] = month.split('-');
              const lastDay = new Date(Number(year), Number(mon), 0).getDate();
              navigate(
                `/transactions?from=${year}-${mon}-01&to=${year}-${mon}-${String(lastDay).padStart(2, '0')}`
              );
            },
          },
        },
      },
    ],
    credits: { enabled: false },
  };

  // ── Opções do gráfico de categorias (pizza) ─────────────────────────────

  const categoryChartOptions: Highcharts.Options = {
    chart: { type: 'pie', height: 280 },
    title: { text: undefined },
    tooltip: {
      pointFormatter() {
        return `<b>${this.name}</b>: ${formatBRL(this.y ?? 0)} (${(this.percentage ?? 0).toFixed(1)}%)`;
      },
    },
    plotOptions: {
      pie: {
        innerSize: '50%',
        dataLabels: {
          enabled: true,
          format: '{point.name}: {point.percentage:.1f}%',
          style: { fontSize: '11px' },
        },
      },
    },
    series: [
      {
        type: 'pie',
        name: 'Gastos',
        data: categories.map((c) => ({ name: c.category, y: c.total })),
      },
    ],
    credits: { enabled: false },
  };

  // ── Compromissos do mês corrente ────────────────────────────────────────

  const currentMonth = currentYearMonth();
  const currentCommitment = futureCommitments.find((fc) => fc.month === currentMonth);

  // ── Totais por cartão ───────────────────────────────────────────────────

  const total7092 = categories7092.reduce((acc, c) => acc + c.total, 0);
  const total7698 = categories7698.reduce((acc, c) => acc + c.total, 0);
  const totalConsolidado = total7092 + total7698;

  // ── Render ──────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold text-gray-900">Dashboard</h2>

      {/* ── Linha de cards ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">

        {/* Saldo atual */}
        <Card title="Saldo Atual">
          {loadingBalance ? (
            <LoadingSpinner />
          ) : errorBalance ? (
            <ErrorMessage message={errorBalance} />
          ) : latestBalance !== null ? (
            <p
              className={[
                'text-2xl font-bold',
                latestBalance >= 0 ? 'text-green-600' : 'text-red-600',
              ].join(' ')}
            >
              {formatBRL(latestBalance)}
            </p>
          ) : (
            <p className="text-sm text-gray-400">Sem dados de extrato</p>
          )}
        </Card>

        {/* Projeção do mês — componente autocontido */}
        <ProjectionCard />

        {/* Compromissos futuros */}
        <Card title="Compromissos Futuros (mês atual)">
          {loadingFuture ? (
            <LoadingSpinner />
          ) : errorFuture ? (
            <ErrorMessage message={errorFuture} />
          ) : currentCommitment ? (
            <div className="space-y-1">
              <p className="text-2xl font-bold text-orange-600">
                {formatBRL(currentCommitment.total)}
              </p>
              {currentCommitment.byCard.length > 0 && (
                <ul className="text-xs text-gray-500 space-y-0.5 mt-1">
                  {currentCommitment.byCard.map((bc) => (
                    <li key={bc.cardLast4}>
                      Cartão {bc.cardLast4}:{' '}
                      <span className="font-medium text-gray-700">{formatBRL(bc.total)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p className="text-sm text-gray-400">Nenhum compromisso no mês atual</p>
          )}
        </Card>

        {/* Totais por cartão */}
        <Card title="Totais por Cartão">
          {loadingCategories ? (
            <LoadingSpinner />
          ) : errorCategories ? (
            <ErrorMessage message={errorCategories} />
          ) : (
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Cartão 7092</span>
                <span className="font-semibold text-gray-800">{formatBRL(total7092)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Cartão 7698</span>
                <span className="font-semibold text-gray-800">{formatBRL(total7698)}</span>
              </div>
              <div className="border-t border-gray-100 pt-2 flex justify-between text-sm">
                <span className="text-gray-700 font-medium">Total</span>
                <span className="font-bold text-gray-900">{formatBRL(totalConsolidado)}</span>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* ── Gráficos ── */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">

        {/* Gráfico mensal */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">
            Total de Saídas por Mês
          </h3>
          {loadingMonthly ? (
            <LoadingSpinner />
          ) : errorMonthly ? (
            <ErrorMessage message={errorMonthly} />
          ) : monthly.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-10">Sem dados mensais</p>
          ) : (
            <HighchartsReact
              highcharts={Highcharts}
              options={monthlyChartOptions}
              ref={monthlyChartRef}
            />
          )}
          <p className="text-xs text-gray-400 mt-2">
            Clique em uma barra para ver as transações do mês
          </p>
        </div>

        {/* Gráfico de categorias */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">
            Distribuição por Categoria
          </h3>
          {loadingCategories ? (
            <LoadingSpinner />
          ) : errorCategories ? (
            <ErrorMessage message={errorCategories} />
          ) : categories.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-10">Sem dados de categoria</p>
          ) : (
            <HighchartsReact
              highcharts={Highcharts}
              options={categoryChartOptions}
              ref={categoryChartRef}
            />
          )}
        </div>
      </div>
    </div>
  );
}
