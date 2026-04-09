import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsService } from './analytics.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AnalyticsService', () => {
  let service: AnalyticsService;

  beforeEach(async () => {
    const mockPrisma = {
      transaction: { findMany: jest.fn() },
      category: { findMany: jest.fn().mockResolvedValue([]) },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnalyticsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<AnalyticsService>(AnalyticsService);
  });

  // ─── Testes de projeção ───────────────────────────────────────────────────────

  describe('calculateProjection', () => {
    it('deve usar média dos 3 meses quando 3 meses estão disponíveis', () => {
      // Arrange
      const invoiceMonthlyTotals = [3000, 4000, 5000]; // média = 4000
      const statementMonthlyTotals = [1000, 2000, 3000]; // média = 2000

      // Act
      const result = service.calculateProjection({
        invoiceMonthlyTotals,
        statementMonthlyTotals,
        realizedInvoice: 0,
        realizedStatement: 0,
        futureTotal: 0,
        currentDay: 15,
        lastDayOfMonth: 31,
      });

      // Assert
      expect(result.monthsUsed).toBe(3);
      expect(result.bySource.invoice.projected).toBe(4000);
      expect(result.bySource.statement.projected).toBe(2000);
      expect(result.projectedTotal).toBe(6000);
    });

    it('deve usar os meses disponíveis e retornar monthsUsed correto quando há menos de 3 meses', () => {
      // Arrange — apenas 1 mês disponível
      const invoiceMonthlyTotals = [6000];
      const statementMonthlyTotals = [2000];

      // Act
      const result = service.calculateProjection({
        invoiceMonthlyTotals,
        statementMonthlyTotals,
        realizedInvoice: 0,
        realizedStatement: 0,
        futureTotal: 0,
        currentDay: 10,
        lastDayOfMonth: 30,
      });

      // Assert
      expect(result.monthsUsed).toBe(1);
      expect(result.bySource.invoice.projected).toBe(6000);
      expect(result.bySource.statement.projected).toBe(2000);
    });

    it('deve retornar alertThresholdReached = true quando realizado >= 90% da projeção antes do último dia', () => {
      // Arrange — realizado = 9000, projeção = 10000 (90%)
      const result = service.calculateProjection({
        invoiceMonthlyTotals: [8000],
        statementMonthlyTotals: [2000],
        realizedInvoice: 7200,
        realizedStatement: 1800,
        futureTotal: 0,
        currentDay: 20,
        lastDayOfMonth: 31,
      });

      // Assert
      expect(result.alertThresholdReached).toBe(true);
      expect(result.percentRealized).toBe(90);
    });

    it('deve retornar alertThresholdReached = false quando realizado < 90% da projeção', () => {
      // Arrange — realizado = 5000, projeção = 10000 (50%)
      const result = service.calculateProjection({
        invoiceMonthlyTotals: [8000],
        statementMonthlyTotals: [2000],
        realizedInvoice: 4000,
        realizedStatement: 1000,
        futureTotal: 0,
        currentDay: 15,
        lastDayOfMonth: 31,
      });

      // Assert
      expect(result.alertThresholdReached).toBe(false);
      expect(result.percentRealized).toBe(50);
    });

    it('deve somar compromissos futuros ao projectedTotal do mês corrente', () => {
      // Arrange
      const result = service.calculateProjection({
        invoiceMonthlyTotals: [5000],
        statementMonthlyTotals: [1000],
        realizedInvoice: 0,
        realizedStatement: 0,
        futureTotal: 2000, // compromissos futuros
        currentDay: 5,
        lastDayOfMonth: 31,
      });

      // Assert — projeção base = 6000, + 2000 futuros = 8000
      expect(result.projectedTotal).toBe(8000);
    });
  });

  // ─── Testes de compromissos futuros ──────────────────────────────────────────

  describe('calculateFutureCommitments', () => {
    it('deve ignorar parcela única (N=T) — não conta como compromisso futuro', () => {
      // Arrange — parcela 1/1
      const transactions = [
        {
          date: new Date('2025-01-15'),
          amount: 500,
          cardLast4: '7092',
          installmentCurrent: 1,
          installmentTotal: 1,
        },
      ];

      // Act
      const result = service.calculateFutureCommitments(transactions);

      // Assert
      expect(result).toHaveLength(0);
    });

    it('deve calcular corretamente o total por mês para múltiplas parcelas', () => {
      // Arrange — parcela 2/4 (restam 2 parcelas de R$300)
      const transactions = [
        {
          date: new Date('2025-01-15'),
          amount: 300,
          cardLast4: '7092',
          installmentCurrent: 2,
          installmentTotal: 4,
        },
      ];

      // Act
      const result = service.calculateFutureCommitments(transactions);

      // Assert — parcelas restantes: mês +1 (fev/2025) e +2 (mar/2025)
      expect(result).toHaveLength(2);
      expect(result[0].month).toBe('2025-02');
      expect(result[0].total).toBe(300);
      expect(result[1].month).toBe('2025-03');
      expect(result[1].total).toBe(300);
    });

    it('deve agrupar corretamente múltiplos cartões no mesmo mês', () => {
      // Arrange — dois cartões com parcelas no mesmo mês
      const transactions = [
        {
          date: new Date('2025-01-10'),
          amount: 200,
          cardLast4: '7092',
          installmentCurrent: 1,
          installmentTotal: 2,
        },
        {
          date: new Date('2025-01-20'),
          amount: 150,
          cardLast4: '7698',
          installmentCurrent: 1,
          installmentTotal: 2,
        },
      ];

      // Act
      const result = service.calculateFutureCommitments(transactions);

      // Assert — ambos vencem em fev/2025
      expect(result).toHaveLength(1);
      expect(result[0].month).toBe('2025-02');
      expect(result[0].total).toBe(350);
      expect(result[0].byCard).toHaveLength(2);

      const card7092 = result[0].byCard.find((c) => c.cardLast4 === '7092');
      const card7698 = result[0].byCard.find((c) => c.cardLast4 === '7698');
      expect(card7092?.total).toBe(200);
      expect(card7698?.total).toBe(150);
    });
  });
});
