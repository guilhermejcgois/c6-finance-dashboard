import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  CategoryDto,
  CategoryRuleDto,
  CreateCategoryDto,
  CreateCategoryRuleDto,
  CategoryRuleWithRecalcResult,
} from './categories.dto';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Categorias personalizadas ───────────────────────────────────────────────

  async findAllCategories(): Promise<CategoryDto[]> {
    const categories = await this.prisma.category.findMany({
      orderBy: { createdAt: 'asc' },
    });
    return categories.map(this.toCategoryDto);
  }

  async createCategory(dto: CreateCategoryDto): Promise<CategoryDto> {
    const category = await this.prisma.category.create({
      data: {
        name: dto.name,
        parentCategoryIds: dto.parentCategoryIds ?? [],
      },
    });
    return this.toCategoryDto(category);
  }

  // ─── Regras de categorização ─────────────────────────────────────────────────

  async findAllRules(): Promise<CategoryRuleDto[]> {
    const rules = await this.prisma.categoryRule.findMany({
      orderBy: { priority: 'desc' },
    });
    return rules.map(this.toRuleDto);
  }

  async createRule(dto: CreateCategoryRuleDto): Promise<CategoryRuleWithRecalcResult> {
    const rule = await this.prisma.categoryRule.create({
      data: {
        pattern: dto.pattern,
        matchType: dto.matchType,
        categoryName: dto.categoryName,
        priority: dto.priority ?? 0,
      },
    });

    const recategorized = await this.recalculateCategoryAuto();

    return { rule: this.toRuleDto(rule), recategorized };
  }

  async updateRule(
    id: string,
    dto: CreateCategoryRuleDto,
  ): Promise<CategoryRuleWithRecalcResult> {
    const existing = await this.prisma.categoryRule.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Regra com id "${id}" não encontrada.`);
    }

    const rule = await this.prisma.categoryRule.update({
      where: { id },
      data: {
        pattern: dto.pattern,
        matchType: dto.matchType,
        categoryName: dto.categoryName,
        priority: dto.priority ?? 0,
      },
    });

    const recategorized = await this.recalculateCategoryAuto();

    return { rule: this.toRuleDto(rule), recategorized };
  }

  // ─── Recálculo de category_auto ──────────────────────────────────────────────

  /**
   * Recalcula category_auto para todas as transações do extrato que não possuem
   * override manual. Retorna o número de transações que tiveram a categoria alterada.
   */
  async recalculateCategoryAuto(): Promise<number> {
    // Buscar todas as regras ordenadas por prioridade desc
    const rules = await this.prisma.categoryRule.findMany({
      orderBy: { priority: 'desc' },
    });

    // Buscar IDs de transações que possuem override manual
    const overrides = await this.prisma.transactionCategoryOverride.findMany({
      select: { transactionId: true },
    });
    const overriddenIds = new Set(overrides.map((o) => o.transactionId));

    // Buscar transações do extrato sem override manual
    const transactions = await this.prisma.transaction.findMany({
      where: { source: 'statement' },
      select: { id: true, title: true, categoryAuto: true },
    });

    const toUpdate: Array<{ id: string; categoryAuto: string }> = [];

    for (const tx of transactions) {
      if (overriddenIds.has(tx.id)) continue;

      const newCategory = this.applyRules(tx.title ?? '', rules);

      if (newCategory !== tx.categoryAuto) {
        toUpdate.push({ id: tx.id, categoryAuto: newCategory });
      }
    }

    // Atualizar em batch por categoria para minimizar queries
    const byCategory = new Map<string, string[]>();
    for (const { id, categoryAuto } of toUpdate) {
      const ids = byCategory.get(categoryAuto) ?? [];
      ids.push(id);
      byCategory.set(categoryAuto, ids);
    }

    for (const [categoryAuto, ids] of byCategory) {
      await this.prisma.transaction.updateMany({
        where: { id: { in: ids } },
        data: { categoryAuto },
      });
    }

    return toUpdate.length;
  }

  // ─── Lógica de matching ──────────────────────────────────────────────────────

  applyRules(
    title: string,
    rules: Array<{ pattern: string; matchType: string; categoryName: string }>,
  ): string {
    for (const rule of rules) {
      if (this.matches(title, rule)) {
        return rule.categoryName;
      }
    }
    return 'Sem Categoria';
  }

  private matches(
    title: string,
    rule: { pattern: string; matchType: string },
  ): boolean {
    const t = title.toLowerCase();
    const p = rule.pattern.toLowerCase();

    switch (rule.matchType) {
      case 'prefix':
        return t.startsWith(p);
      case 'contains':
        return t.includes(p);
      case 'exact':
        return t === p;
      default:
        return false;
    }
  }

  // ─── Mapeadores ──────────────────────────────────────────────────────────────

  private toCategoryDto(category: {
    id: string;
    name: string;
    parentCategoryIds: string[];
    createdAt: Date;
  }): CategoryDto {
    return {
      id: category.id,
      name: category.name,
      parentCategoryIds: category.parentCategoryIds,
      createdAt: category.createdAt.toISOString(),
    };
  }

  private toRuleDto(rule: {
    id: string;
    pattern: string;
    matchType: string;
    categoryName: string;
    priority: number;
    createdAt: Date;
  }): CategoryRuleDto {
    return {
      id: rule.id,
      pattern: rule.pattern,
      matchType: rule.matchType as 'prefix' | 'contains' | 'exact',
      categoryName: rule.categoryName,
      priority: rule.priority,
      createdAt: rule.createdAt.toISOString(),
    };
  }
}
