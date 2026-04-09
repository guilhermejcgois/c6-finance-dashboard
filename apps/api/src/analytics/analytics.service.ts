import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  MonthlyTotalsDto,
  CategoryDistributionDto,
  FutureCommitmentsDto,
  ProjectionDto,
  GetByCategoryQuery,
} from './analytics.dto';

const FALLBACK_CATEGORY = 'Sem Categoria';

// Formata uma data como "YYYY-MM" (usando UTC para evitar problemas de timezone)
function toYearMonth(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

// Retorna o primeiro dia do mês para uma string "YYYY-MM"
function startOfMonth(yearMonth: string): Date {
  return new Date(`${yearMonth}-01T00:00:00.000Z`);
}

// Retorna o último dia do mês para uma string "YYYY-MM"
function endOfMonth(yearMonth: string): Date {
  const [y, m] = yearMonth.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)); // dia 0 do próximo mês = último dia do mês atual
  return last;
}

// Subtrai N meses de uma string "YYYY-MM" e retorna "YYYY-MM"
function subtractMonths(yearMonth: string, n: number): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 - n, 1));
  return toYearMonth(d);
}

// Adiciona N meses a uma Date e retorna "YYYY-MM"
function addMonthsToDate(date: Date, n: number): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + n, 1));
  return toYearMonth(d);
}

type RawTransaction = {
  date: Date;
  amount: { toNumber(): number };
  type: string;
  source: string;
  cardLast4: string | null;
  categoryAuto: string | null;
  installmentCurrent: number | null;
  installmentTotal: number | null;
  categoryOverride: { categoryName: string } | null;
};

type CustomCategory = {
  name: string;
  parentCategoryIds: string[];
};

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Categoria efetiva (mesma precedência do módulo de transações) ────────────

  getEffectiveCategory(
    tx: Pick<RawTransaction, 'categoryAuto' | 'categoryOverride'>,
    customCategories: CustomCategory[],
  ): string {
    if (tx.categoryOverride?.categoryName) {
      return tx.categoryOverride.categoryName;
    }

    if (tx.categoryAuto) {
      const matched = customCategories.find((cat) =>
        cat.parentCategoryIds.includes(tx.categoryAuto!),
      );
      if (matched) return matched.name;
    }

    if (tx.categoryAuto) {
      return tx.categoryAuto;
    }

    return FALLBACK_CATEGORY;
  }

  // ─── GET /analytics/monthly ───────────────────────────────────────────────────

  async getMonthlyTotals(): Promise<MonthlyTotalsDto[]> {
    const transactions = await this.prisma.transaction.findMany({
      where: {
        isInvoicePayment: false,
        isDuplicate: false,
      },
      select: {
        date: true,
        amount: true,
        type: true,
      },
      orderBy: { date: 'asc' },
    });

    const map = new Map<string, { totalCredit: number; totalDebit: number }>();

    for (const tx of transactions) {
      const month = toYearMonth(tx.date);
      if (!map.has(month)) {
        map.set(month, { totalCredit: 0, totalDebit: 0 });
      }
      const entry = map.get(month)!;
      const amount = tx.amount.toNumber();

      if (tx.type === 'credit') {
        entry.totalCredit += amount;
      } else {
        entry.totalDebit += amount;
      }
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, totals]) => ({
        month,
        totalCredit: Math.round(totals.totalCredit * 100) / 100,
        totalDebit: Math.round(totals.totalDebit * 100) / 100,
      }));
  }

  // ─── GET /analytics/by-category ──────────────────────────────────────────────

  async getCategoryDistribution(
    query: GetByCategoryQuery,
  ): Promise<CategoryDistributionDto[]> {
    const where: Record<string, unknown> = {
      type: 'debit',
      isInvoicePayment: false,
      isDuplicate: false,
    };

    if (query.from || query.to) {
      where['date'] = {};
      if (query.from)
        (where['date'] as Record<string, unknown>)['gte'] = new Date(query.from);
      if (query.to)
        (where['date'] as Record<string, unknown>)['lte'] = new Date(query.to);
    }

    if (query.source) where['source'] = query.source;
    if (query.card) where['cardLast4'] = query.card;

    const transactions = await this.prisma.transaction.findMany({
      where,
      select: {
        amount: true,
        categoryAuto: true,
        categoryOverride: { select: { categoryName: true } },
      },
    });

    const customCategories = await this.prisma.category.findMany();

    const map = new Map<string, number>();
    let grandTotal = 0;

    for (const tx of transactions) {
      const category = this.getEffectiveCategory(
        tx as Pick<RawTransaction, 'categoryAuto' | 'categoryOverride'>,
        customCategories,
      );
      const amount = tx.amount.toNumber();
      map.set(category, (map.get(category) ?? 0) + amount);
      grandTotal += amount;
    }

    if (grandTotal === 0) return [];

    return Array.from(map.entries())
      .map(([category, total]) => ({
        category,
        total: Math.round(total * 100) / 100,
        percentage: Math.round((total / grandTotal) * 10000) / 100,
      }))
      .sort((a, b) => b.total - a.total);
  }

  // ─── GET /analytics/future-commitments ───────────────────────────────────────

  async getFutureCommitments(): Promise<FutureCommitmentsDto[]> {
    const transactions = await this.prisma.transaction.findMany({
      where: {
        installmentCurrent: { not: null },
        installmentTotal: { not: null },
        isDuplicate: false,
      },
      select: {
        date: true,
        amount: true,
        cardLast4: true,
        installmentCurrent: true,
        installmentTotal: true,
      },
    });

    // Estrutura: month -> cardLast4 -> total
    const map = new Map<string, Map<string, number>>();

    for (const tx of transactions) {
      const current = tx.installmentCurrent!;
      const total = tx.installmentTotal!;

      // Parcela única (N=T) não conta como compromisso futuro
      if (current >= total) continue;

      const remaining = total - current;
      const amount = tx.amount.toNumber();
      const card = tx.cardLast4 ?? 'unknown';

      // Para cada parcela futura, estimar o mês de vencimento
      for (let i = 1; i <= remaining; i++) {
        const month = addMonthsToDate(tx.date, i);

        if (!map.has(month)) {
          map.set(month, new Map());
        }
        const cardMap = map.get(month)!;
        cardMap.set(card, (cardMap.get(card) ?? 0) + amount);
      }
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, cardMap]) => {
        const byCard = Array.from(cardMap.entries()).map(([cardLast4, total]) => ({
          cardLast4,
          total: Math.round(total * 100) / 100,
        }));
        const total = byCard.reduce((sum, c) => sum + c.total, 0);
        return {
          month,
          total: Math.round(total * 100) / 100,
          byCard,
        };
      });
  }

  // ─── GET /analytics/projection ───────────────────────────────────────────────

  async getProjection(): Promise<ProjectionDto> {
    const now = new Date();
    const currentMonth = toYearMonth(now);

    // Buscar até 3 meses anteriores com dados
    const MAX_MONTHS = 3;
    const previousMonths: string[] = [];

    for (let i = 1; i <= MAX_MONTHS; i++) {
      previousMonths.push(subtractMonths(currentMonth, i));
    }

    // Calcular gastos por mês e por fonte para os meses anteriores
    const invoiceMonthlyTotals: number[] = [];
    const statementMonthlyTotals: number[] = [];

    for (const month of previousMonths) {
      const start = startOfMonth(month);
      const end = endOfMonth(month);

      const txs = await this.prisma.transaction.findMany({
        where: {
          date: { gte: start, lte: end },
          type: 'debit',
          isInvoicePayment: false,
          isDuplicate: false,
        },
        select: { amount: true, source: true },
      });

      if (txs.length === 0) continue;

      let invoiceTotal = 0;
      let statementTotal = 0;

      for (const tx of txs) {
        const amount = tx.amount.toNumber();
        if (tx.source === 'invoice') {
          invoiceTotal += amount;
        } else {
          statementTotal += amount;
        }
      }

      invoiceMonthlyTotals.push(invoiceTotal);
      statementMonthlyTotals.push(statementTotal);
    }

    const monthsUsed = invoiceMonthlyTotals.length;

    // Se não há meses anteriores, projeção é zero
    const projectedInvoice =
      monthsUsed > 0
        ? invoiceMonthlyTotals.reduce((s, v) => s + v, 0) / monthsUsed
        : 0;
    const projectedStatement =
      monthsUsed > 0
        ? statementMonthlyTotals.reduce((s, v) => s + v, 0) / monthsUsed
        : 0;

    // Calcular total realizado no mês corrente
    const currentStart = startOfMonth(currentMonth);
    const currentEnd = endOfMonth(currentMonth);

    const currentTxs = await this.prisma.transaction.findMany({
      where: {
        date: { gte: currentStart, lte: currentEnd },
        type: 'debit',
        isInvoicePayment: false,
        isDuplicate: false,
      },
      select: { amount: true, source: true },
    });

    let realizedInvoice = 0;
    let realizedStatement = 0;

    for (const tx of currentTxs) {
      const amount = tx.amount.toNumber();
      if (tx.source === 'invoice') {
        realizedInvoice += amount;
      } else {
        realizedStatement += amount;
      }
    }

    const projectedTotal = projectedInvoice + projectedStatement;
    const realizedTotal = realizedInvoice + realizedStatement;

    const percentRealized =
      projectedTotal > 0
        ? Math.round((realizedTotal / projectedTotal) * 10000) / 100
        : 0;

    // alertThresholdReached: realizado >= 90% da projeção E dia atual < último dia do mês
    const lastDayOfMonth = endOfMonth(currentMonth).getUTCDate();
    const currentDay = now.getUTCDate();
    const alertThresholdReached =
      projectedTotal > 0 &&
      realizedTotal / projectedTotal >= 0.9 &&
      currentDay < lastDayOfMonth;

    // Compromissos futuros do mês corrente
    const futureCommitments = await this.getFutureCommitments();
    const currentMonthCommitments = futureCommitments.find(
      (fc) => fc.month === currentMonth,
    );
    const futureTotal = currentMonthCommitments?.total ?? 0;

    return {
      projectedTotal: Math.round((projectedTotal + futureTotal) * 100) / 100,
      realizedTotal: Math.round(realizedTotal * 100) / 100,
      percentRealized,
      alertThresholdReached,
      monthsUsed: Math.max(monthsUsed, 1),
      bySource: {
        invoice: {
          projected: Math.round(projectedInvoice * 100) / 100,
          realized: Math.round(realizedInvoice * 100) / 100,
        },
        statement: {
          projected: Math.round(projectedStatement * 100) / 100,
          realized: Math.round(realizedStatement * 100) / 100,
        },
      },
    };
  }

  // ─── Métodos auxiliares expostos para testes ──────────────────────────────────

  /**
   * Calcula a projeção a partir de dados já buscados (para facilitar testes unitários).
   */
  calculateProjection(params: {
    invoiceMonthlyTotals: number[];
    statementMonthlyTotals: number[];
    realizedInvoice: number;
    realizedStatement: number;
    futureTotal: number;
    currentDay: number;
    lastDayOfMonth: number;
  }): ProjectionDto {
    const {
      invoiceMonthlyTotals,
      statementMonthlyTotals,
      realizedInvoice,
      realizedStatement,
      futureTotal,
      currentDay,
      lastDayOfMonth,
    } = params;

    const monthsUsed = invoiceMonthlyTotals.length;

    const projectedInvoice =
      monthsUsed > 0
        ? invoiceMonthlyTotals.reduce((s, v) => s + v, 0) / monthsUsed
        : 0;
    const projectedStatement =
      monthsUsed > 0
        ? statementMonthlyTotals.reduce((s, v) => s + v, 0) / monthsUsed
        : 0;

    const projectedTotal = projectedInvoice + projectedStatement;
    const realizedTotal = realizedInvoice + realizedStatement;

    const percentRealized =
      projectedTotal > 0
        ? Math.round((realizedTotal / projectedTotal) * 10000) / 100
        : 0;

    const alertThresholdReached =
      projectedTotal > 0 &&
      realizedTotal / projectedTotal >= 0.9 &&
      currentDay < lastDayOfMonth;

    return {
      projectedTotal: Math.round((projectedTotal + futureTotal) * 100) / 100,
      realizedTotal: Math.round(realizedTotal * 100) / 100,
      percentRealized,
      alertThresholdReached,
      monthsUsed: Math.max(monthsUsed, 1),
      bySource: {
        invoice: {
          projected: Math.round(projectedInvoice * 100) / 100,
          realized: Math.round(realizedInvoice * 100) / 100,
        },
        statement: {
          projected: Math.round(projectedStatement * 100) / 100,
          realized: Math.round(realizedStatement * 100) / 100,
        },
      },
    };
  }

  /**
   * Calcula compromissos futuros a partir de dados já buscados (para facilitar testes unitários).
   */
  calculateFutureCommitments(
    transactions: {
      date: Date;
      amount: number;
      cardLast4: string | null;
      installmentCurrent: number;
      installmentTotal: number;
    }[],
  ): FutureCommitmentsDto[] {
    const map = new Map<string, Map<string, number>>();

    for (const tx of transactions) {
      const current = tx.installmentCurrent;
      const total = tx.installmentTotal;

      if (current >= total) continue;

      const remaining = total - current;
      const card = tx.cardLast4 ?? 'unknown';

      for (let i = 1; i <= remaining; i++) {
        const month = addMonthsToDate(tx.date, i);

        if (!map.has(month)) {
          map.set(month, new Map());
        }
        const cardMap = map.get(month)!;
        cardMap.set(card, (cardMap.get(card) ?? 0) + tx.amount);
      }
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, cardMap]) => {
        const byCard = Array.from(cardMap.entries()).map(([cardLast4, total]) => ({
          cardLast4,
          total: Math.round(total * 100) / 100,
        }));
        const total = byCard.reduce((sum, c) => sum + c.total, 0);
        return {
          month,
          total: Math.round(total * 100) / 100,
          byCard,
        };
      });
  }
}
