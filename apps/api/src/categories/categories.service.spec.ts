import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { CategoriesService } from './categories.service';
import { PrismaService } from '../prisma/prisma.service';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeRule(overrides: Partial<ReturnType<typeof baseRule>> = {}) {
  return { ...baseRule(), ...overrides };
}

function baseRule() {
  return {
    id: 'rule-1',
    pattern: 'Pix enviado',
    matchType: 'prefix',
    categoryName: 'Transferência/Pix',
    priority: 50,
    createdAt: new Date('2025-01-01'),
  };
}

function makeTx(overrides: Partial<ReturnType<typeof baseTx>> = {}) {
  return { ...baseTx(), ...overrides };
}

function baseTx() {
  return {
    id: 'tx-1',
    title: 'Pix enviado para João',
    categoryAuto: 'Sem Categoria',
  };
}

// ─── Suite ───────────────────────────────────────────────────────────────────

describe('CategoriesService', () => {
  let service: CategoriesService;
  let prisma: jest.Mocked<PrismaService>;

  beforeEach(async () => {
    const mockPrisma = {
      category: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
      categoryRule: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      transactionCategoryOverride: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      transaction: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CategoriesService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<CategoriesService>(CategoriesService);
    prisma = module.get(PrismaService);
  });

  // ─── applyRules ──────────────────────────────────────────────────────────────

  describe('applyRules', () => {
    it('deve aplicar regra de maior prioridade primeiro', () => {
      const rules = [
        { pattern: 'pix', matchType: 'contains', categoryName: 'Pix Genérico', priority: 10 },
        { pattern: 'Pix enviado', matchType: 'prefix', categoryName: 'Transferência/Pix', priority: 50 },
      ];
      // Regras já devem chegar ordenadas por prioridade desc (como o service faz ao buscar do banco)
      const sorted = [...rules].sort((a, b) => b.priority - a.priority);

      const result = service.applyRules('Pix enviado para João', sorted);

      expect(result).toBe('Transferência/Pix');
    });

    it('deve retornar "Sem Categoria" quando nenhuma regra corresponde', () => {
      const rules = [
        { pattern: 'BOLETO', matchType: 'exact', categoryName: 'Pagamento/Boleto', priority: 50 },
      ];

      const result = service.applyRules('Pix enviado para João', rules);

      expect(result).toBe('Sem Categoria');
    });

    it('deve aplicar match do tipo "contains" corretamente', () => {
      const rules = [
        { pattern: 'RECORRENCIA', matchType: 'contains', categoryName: 'Transferência/Recorrente', priority: 80 },
      ];

      const result = service.applyRules('RECORRENCIA PIX MENSAL', rules);

      expect(result).toBe('Transferência/Recorrente');
    });

    it('deve aplicar match do tipo "exact" corretamente', () => {
      const rules = [
        { pattern: 'Boleto', matchType: 'exact', categoryName: 'Pagamento/Boleto', priority: 50 },
      ];

      expect(service.applyRules('Boleto', rules)).toBe('Pagamento/Boleto');
      expect(service.applyRules('Boleto pago', rules)).toBe('Sem Categoria');
    });
  });

  // ─── recalculateCategoryAuto ─────────────────────────────────────────────────

  describe('recalculateCategoryAuto', () => {
    it('deve recalcular category_auto apenas para transações sem override manual', async () => {
      const rule = makeRule();
      const txSemOverride = makeTx({ id: 'tx-sem-override', title: 'Pix enviado para Maria' });
      const txComOverride = makeTx({ id: 'tx-com-override', title: 'Pix enviado para João' });

      (prisma.categoryRule.findMany as jest.Mock).mockResolvedValue([rule]);
      (prisma.transactionCategoryOverride.findMany as jest.Mock).mockResolvedValue([
        { transactionId: 'tx-com-override' },
      ]);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
        txSemOverride,
        txComOverride,
      ]);

      await service.recalculateCategoryAuto();

      // Apenas a transação sem override deve ser atualizada
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ['tx-sem-override'] } },
          data: { categoryAuto: 'Transferência/Pix' },
        }),
      );
    });

    it('deve preservar transações com override manual intactas', async () => {
      const rule = makeRule();
      const txComOverride = makeTx({ id: 'tx-com-override', title: 'Pix enviado para João' });

      (prisma.categoryRule.findMany as jest.Mock).mockResolvedValue([rule]);
      (prisma.transactionCategoryOverride.findMany as jest.Mock).mockResolvedValue([
        { transactionId: 'tx-com-override' },
      ]);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([txComOverride]);

      const recategorized = await service.recalculateCategoryAuto();

      // Nenhuma transação deve ser atualizada
      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(recategorized).toBe(0);
    });

    it('deve retornar o número correto de transações recategorizadas', async () => {
      const rule = makeRule();
      const txs = [
        makeTx({ id: 'tx-1', title: 'Pix enviado para A', categoryAuto: 'Sem Categoria' }),
        makeTx({ id: 'tx-2', title: 'Pix enviado para B', categoryAuto: 'Sem Categoria' }),
        makeTx({ id: 'tx-3', title: 'Compra no mercado', categoryAuto: 'Sem Categoria' }),
      ];

      (prisma.categoryRule.findMany as jest.Mock).mockResolvedValue([rule]);
      (prisma.transactionCategoryOverride.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(txs);

      const recategorized = await service.recalculateCategoryAuto();

      // tx-1 e tx-2 correspondem ao padrão "Pix enviado" (prefix), tx-3 não
      expect(recategorized).toBe(2);
    });

    it('deve aplicar regra de maior prioridade primeiro ao recalcular', async () => {
      const rules = [
        makeRule({ id: 'rule-low', pattern: 'pix', matchType: 'contains', categoryName: 'Pix Genérico', priority: 10 }),
        makeRule({ id: 'rule-high', pattern: 'Pix enviado', matchType: 'prefix', categoryName: 'Transferência/Pix', priority: 50 }),
      ];
      const tx = makeTx({ id: 'tx-1', title: 'Pix enviado para Maria', categoryAuto: 'Sem Categoria' });

      // O banco retorna ordenado por priority desc
      (prisma.categoryRule.findMany as jest.Mock).mockResolvedValue(rules);
      (prisma.transactionCategoryOverride.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([tx]);

      await service.recalculateCategoryAuto();

      // A regra de maior prioridade (prefix "Pix enviado") deve vencer
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { categoryAuto: 'Transferência/Pix' },
        }),
      );
    });

    it('não deve atualizar transações cuja categoria não mudou', async () => {
      const rule = makeRule();
      // Transação já está com a categoria correta
      const tx = makeTx({ id: 'tx-1', title: 'Pix enviado para Maria', categoryAuto: 'Transferência/Pix' });

      (prisma.categoryRule.findMany as jest.Mock).mockResolvedValue([rule]);
      (prisma.transactionCategoryOverride.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([tx]);

      const recategorized = await service.recalculateCategoryAuto();

      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(recategorized).toBe(0);
    });
  });

  // ─── createRule ──────────────────────────────────────────────────────────────

  describe('createRule', () => {
    it('deve criar regra e retornar resultado com número de transações recategorizadas', async () => {
      const rule = makeRule();
      const tx = makeTx({ id: 'tx-1', title: 'Pix enviado para Maria', categoryAuto: 'Sem Categoria' });

      (prisma.categoryRule.create as jest.Mock).mockResolvedValue(rule);
      (prisma.categoryRule.findMany as jest.Mock).mockResolvedValue([rule]);
      (prisma.transactionCategoryOverride.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([tx]);

      const result = await service.createRule({
        pattern: rule.pattern,
        matchType: rule.matchType as 'prefix',
        categoryName: rule.categoryName,
        priority: rule.priority,
      });

      expect(result.rule.id).toBe(rule.id);
      expect(result.recategorized).toBe(1);
    });
  });

  // ─── updateRule ──────────────────────────────────────────────────────────────

  describe('updateRule', () => {
    it('deve lançar NotFoundException quando a regra não existe', async () => {
      (prisma.categoryRule.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        service.updateRule('id-inexistente', {
          pattern: 'X',
          matchType: 'exact',
          categoryName: 'Y',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve atualizar regra e retornar resultado com recategorização', async () => {
      const rule = makeRule({ categoryName: 'Transferência/Pix Atualizado' });

      (prisma.categoryRule.findUnique as jest.Mock).mockResolvedValue(rule);
      (prisma.categoryRule.update as jest.Mock).mockResolvedValue(rule);
      (prisma.categoryRule.findMany as jest.Mock).mockResolvedValue([rule]);
      (prisma.transactionCategoryOverride.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.updateRule('rule-1', {
        pattern: rule.pattern,
        matchType: rule.matchType as 'prefix',
        categoryName: rule.categoryName,
        priority: rule.priority,
      });

      expect(result.rule.categoryName).toBe('Transferência/Pix Atualizado');
    });
  });
});
