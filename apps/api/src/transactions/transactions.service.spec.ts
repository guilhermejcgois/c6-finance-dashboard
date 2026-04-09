import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { TransactionsService } from './transactions.service';
import { PrismaService } from '../prisma/prisma.service';

// Fábrica de transação mock com valores padrão
function makeTx(overrides: Partial<ReturnType<typeof baseTx>> = {}) {
  return { ...baseTx(), ...overrides };
}

function baseTx() {
  return {
    id: 'tx-1',
    source: 'invoice',
    date: new Date('2025-03-15'),
    accountingDate: null,
    title: 'Compra',
    description: 'Descrição',
    amount: { toNumber: () => 100 },
    type: 'debit',
    balance: null,
    cardLast4: '7092',
    categoryAuto: 'Restaurante',
    installmentCurrent: null,
    installmentTotal: null,
    amountUsd: null,
    exchangeRate: null,
    isInvoicePayment: false,
    isDuplicate: false,
    categoryOverride: null,
  };
}

describe('TransactionsService', () => {
  let service: TransactionsService;
  let prisma: jest.Mocked<PrismaService>;

  beforeEach(async () => {
    const mockPrisma = {
      transaction: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
      category: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      transactionCategoryOverride: {
        upsert: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<TransactionsService>(TransactionsService);
    prisma = module.get(PrismaService);
  });

  // ─── Testes de filtro ────────────────────────────────────────────────────────

  describe('filtro por from/to', () => {
    it('deve passar o filtro de data corretamente ao banco', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      await service.findAll({ from: '2025-01-01', to: '2025-01-31' });

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            date: {
              gte: new Date('2025-01-01'),
              lte: new Date('2025-01-31'),
            },
          }),
        }),
      );
    });

    it('deve retornar apenas transações no período quando filtrado em memória', async () => {
      const txInRange = makeTx({ id: 'tx-in', date: new Date('2025-01-15') });
      const txOutRange = makeTx({ id: 'tx-out', date: new Date('2025-02-15') });

      // Simula que o banco já filtrou por data (comportamento real do Prisma)
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([txInRange]);

      const result = await service.findAll({ from: '2025-01-01', to: '2025-01-31' });

      expect(result.data).toHaveLength(1);
      expect(result.data[0].id).toBe('tx-in');
      // txOutRange não deve aparecer
      expect(result.data.find((t) => t.id === txOutRange.id)).toBeUndefined();
    });
  });

  describe('filtro por source', () => {
    it('deve passar o filtro de source ao banco', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      await service.findAll({ source: 'statement' });

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ source: 'statement' }),
        }),
      );
    });

    it('deve retornar apenas transações da fonte correta', async () => {
      const txStatement = makeTx({ id: 'tx-stmt', source: 'statement' });
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([txStatement]);

      const result = await service.findAll({ source: 'statement' });

      expect(result.data).toHaveLength(1);
      expect(result.data[0].source).toBe('statement');
    });
  });

  describe('filtro por card', () => {
    it('deve passar o filtro de cardLast4 ao banco', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      await service.findAll({ card: '7092' });

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ cardLast4: '7092' }),
        }),
      );
    });

    it('deve retornar apenas transações do cartão correto', async () => {
      const tx7092 = makeTx({ id: 'tx-7092', cardLast4: '7092' });
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([tx7092]);

      const result = await service.findAll({ card: '7092' });

      expect(result.data).toHaveLength(1);
      expect(result.data[0].cardLast4).toBe('7092');
    });
  });

  // ─── Testes de paginação ─────────────────────────────────────────────────────

  describe('paginação', () => {
    it('deve retornar o número correto de itens por página', async () => {
      const txs = Array.from({ length: 10 }, (_, i) =>
        makeTx({ id: `tx-${i}` }),
      );
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(txs);

      const result = await service.findAll({ page: 1, pageSize: 3 });

      expect(result.data).toHaveLength(3);
      expect(result.total).toBe(10);
      expect(result.page).toBe(1);
      expect(result.pageSize).toBe(3);
    });

    it('deve retornar a segunda página corretamente', async () => {
      const txs = Array.from({ length: 10 }, (_, i) =>
        makeTx({ id: `tx-${i}` }),
      );
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(txs);

      const result = await service.findAll({ page: 2, pageSize: 3 });

      expect(result.data).toHaveLength(3);
      expect(result.data[0].id).toBe('tx-3');
    });

    it('deve limitar pageSize ao máximo de 200', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.findAll({ pageSize: 999 });

      expect(result.pageSize).toBe(200);
    });
  });

  // ─── Testes de categoria efetiva ─────────────────────────────────────────────

  describe('getEffectiveCategory', () => {
    it('deve usar override manual quando disponível', () => {
      const tx = {
        categoryAuto: 'Restaurante',
        categoryOverride: { categoryName: 'Alimentação' },
      };

      const result = service.getEffectiveCategory(tx, []);

      expect(result).toBe('Alimentação');
    });

    it('deve usar categoria personalizada por agrupamento quando categoryAuto está nos parentCategoryIds', () => {
      const tx = {
        categoryAuto: 'Restaurante',
        categoryOverride: null,
      };
      const customCategories = [
        { name: 'Alimentação', parentCategoryIds: ['Restaurante', 'Supermercado'] },
      ];

      const result = service.getEffectiveCategory(tx, customCategories);

      expect(result).toBe('Alimentação');
    });

    it('deve usar category_auto como fallback quando não há override nem categoria personalizada', () => {
      const tx = {
        categoryAuto: 'Transporte',
        categoryOverride: null,
      };

      const result = service.getEffectiveCategory(tx, []);

      expect(result).toBe('Transporte');
    });

    it('deve retornar "Sem Categoria" quando nenhuma categoria está disponível', () => {
      const tx = {
        categoryAuto: null,
        categoryOverride: null,
      };

      const result = service.getEffectiveCategory(tx, []);

      expect(result).toBe('Sem Categoria');
    });

    it('deve priorizar override manual sobre categoria personalizada por agrupamento', () => {
      const tx = {
        categoryAuto: 'Restaurante',
        categoryOverride: { categoryName: 'Override Manual' },
      };
      const customCategories = [
        { name: 'Alimentação', parentCategoryIds: ['Restaurante'] },
      ];

      const result = service.getEffectiveCategory(tx, customCategories);

      expect(result).toBe('Override Manual');
    });
  });

  // ─── Testes de updateCategory ────────────────────────────────────────────────

  describe('updateCategory', () => {
    it('deve lançar NotFoundException quando a transação não existe', async () => {
      (prisma.transaction.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.updateCategory('id-inexistente', 'Alimentação')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('deve fazer upsert do override e retornar a transação atualizada', async () => {
      const tx = makeTx({ categoryOverride: { categoryName: 'Alimentação' } });
      (prisma.transaction.findUnique as jest.Mock)
        .mockResolvedValueOnce(tx) // primeira chamada: verificar existência
        .mockResolvedValueOnce(tx); // segunda chamada: buscar atualizado
      (prisma.transactionCategoryOverride.upsert as jest.Mock).mockResolvedValue({});

      const result = await service.updateCategory('tx-1', 'Alimentação');

      expect(prisma.transactionCategoryOverride.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { transactionId: 'tx-1' },
          create: { transactionId: 'tx-1', categoryName: 'Alimentação' },
          update: expect.objectContaining({ categoryName: 'Alimentação' }),
        }),
      );
      expect(result.effectiveCategory).toBe('Alimentação');
    });
  });
});
