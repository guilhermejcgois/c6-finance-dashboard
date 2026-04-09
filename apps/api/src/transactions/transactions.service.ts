import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  TransactionDto,
  TransactionListResponse,
  GetTransactionsQuery,
} from './transactions.dto';

const PAGE_SIZE_MAX = 200;
const PAGE_SIZE_DEFAULT = 50;
const PAGE_DEFAULT = 1;
const FALLBACK_CATEGORY = 'Sem Categoria';

type TransactionWithOverride = {
  id: string;
  source: string;
  date: Date;
  accountingDate: Date | null;
  title: string | null;
  description: string | null;
  amount: { toNumber(): number };
  type: string;
  balance: { toNumber(): number } | null;
  cardLast4: string | null;
  categoryAuto: string | null;
  installmentCurrent: number | null;
  installmentTotal: number | null;
  amountUsd: { toNumber(): number } | null;
  exchangeRate: { toNumber(): number } | null;
  isInvoicePayment: boolean;
  isDuplicate: boolean;
  categoryOverride: { categoryName: string } | null;
};

type CustomCategory = {
  name: string;
  parentCategoryIds: string[];
};

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: GetTransactionsQuery): Promise<TransactionListResponse> {
    const page = Math.max(1, Number(query.page) || PAGE_DEFAULT);
    const pageSize = Math.min(
      PAGE_SIZE_MAX,
      Math.max(1, Number(query.pageSize) || PAGE_SIZE_DEFAULT),
    );

    // Montar filtros do banco (exceto category, que é aplicado em memória)
    const where: Record<string, unknown> = {};

    if (query.from || query.to) {
      where['date'] = {};
      if (query.from) (where['date'] as Record<string, unknown>)['gte'] = new Date(query.from);
      if (query.to) (where['date'] as Record<string, unknown>)['lte'] = new Date(query.to);
    }

    if (query.card) {
      where['cardLast4'] = query.card;
    }

    if (query.source) {
      where['source'] = query.source;
    }

    if (query.type) {
      where['type'] = query.type;
    }

    // Buscar categorias personalizadas uma vez para aplicar em memória
    const customCategories = await this.prisma.category.findMany();

    // Buscar todas as transações que passam nos filtros de banco
    const rawTransactions = await this.prisma.transaction.findMany({
      where,
      include: { categoryOverride: true },
      orderBy: { date: 'desc' },
    });

    // Mapear para DTO com categoria efetiva
    const allDtos = rawTransactions.map((tx) =>
      this.toDto(tx as TransactionWithOverride, customCategories),
    );

    // Filtrar por categoria efetiva em memória
    const filtered = query.category
      ? allDtos.filter((dto) => dto.effectiveCategory === query.category)
      : allDtos;

    const total = filtered.length;
    const data = filtered.slice((page - 1) * pageSize, page * pageSize);

    return { data, total, page, pageSize };
  }

  async updateCategory(id: string, categoryName: string): Promise<TransactionDto> {
    const tx = await this.prisma.transaction.findUnique({
      where: { id },
      include: { categoryOverride: true },
    });

    if (!tx) {
      throw new NotFoundException(`Transação com id "${id}" não encontrada.`);
    }

    await this.prisma.transactionCategoryOverride.upsert({
      where: { transactionId: id },
      create: { transactionId: id, categoryName },
      update: { categoryName, overriddenAt: new Date() },
    });

    const updated = await this.prisma.transaction.findUnique({
      where: { id },
      include: { categoryOverride: true },
    });

    const customCategories = await this.prisma.category.findMany();

    return this.toDto(updated as TransactionWithOverride, customCategories);
  }

  // Determina a categoria efetiva seguindo a precedência definida no design
  getEffectiveCategory(
    tx: Pick<TransactionWithOverride, 'categoryAuto' | 'categoryOverride'>,
    customCategories: CustomCategory[],
  ): string {
    // 1º — override manual
    if (tx.categoryOverride?.categoryName) {
      return tx.categoryOverride.categoryName;
    }

    // 2º — categoria personalizada por agrupamento
    if (tx.categoryAuto) {
      const matched = customCategories.find((cat) =>
        cat.parentCategoryIds.includes(tx.categoryAuto!),
      );
      if (matched) return matched.name;
    }

    // 3º — category_auto
    if (tx.categoryAuto) {
      return tx.categoryAuto;
    }

    // 4º — fallback
    return FALLBACK_CATEGORY;
  }

  private toDto(
    tx: TransactionWithOverride,
    customCategories: CustomCategory[],
  ): TransactionDto {
    return {
      id: tx.id,
      source: tx.source as 'statement' | 'invoice',
      date: tx.date.toISOString().split('T')[0],
      accountingDate: tx.accountingDate
        ? tx.accountingDate.toISOString().split('T')[0]
        : undefined,
      title: tx.title ?? undefined,
      description: tx.description ?? '',
      amount: tx.amount.toNumber(),
      type: tx.type as 'credit' | 'debit',
      balance: tx.balance ? tx.balance.toNumber() : undefined,
      cardLast4: tx.cardLast4 ?? undefined,
      effectiveCategory: this.getEffectiveCategory(tx, customCategories),
      categoryAuto: tx.categoryAuto ?? undefined,
      installmentCurrent: tx.installmentCurrent ?? undefined,
      installmentTotal: tx.installmentTotal ?? undefined,
      amountUsd: tx.amountUsd ? tx.amountUsd.toNumber() : undefined,
      exchangeRate: tx.exchangeRate ? tx.exchangeRate.toNumber() : undefined,
      isInvoicePayment: tx.isInvoicePayment,
      isDuplicate: tx.isDuplicate,
    };
  }
}
