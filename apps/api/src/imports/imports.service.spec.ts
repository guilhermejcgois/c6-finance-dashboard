import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { ImportsService } from './imports.service';
import { PrismaService } from '../prisma/prisma.service';

// CSV mínimo de extrato válido
const STATEMENT_CSV = `Tipo do Arquivo,Extrato
Agência,1
Conta,8379750
Data de Geração,01/06/2025
Período,01/05/2025,31/05/2025

Data Lançamento,Data Contábil,Título,Descrição,Entrada(R$),Saída(R$),Saldo do Dia(R$)
15/05/2025,15/05/2025,Pix enviado,Pagamento amigo,0,100,900
20/05/2025,20/05/2025,RECEBIMENTO DE TED,Salário,5000,0,5900
`;

// CSV mínimo de fatura válida
const INVOICE_CSV = `Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)
10/05/2025;LOJA ABC;7092;Compras;Compra na loja;Única;0;0;150,00
12/05/2025;RESTAURANTE XYZ;7092;Alimentação;Almoço;1/3;0;0;90,00
`;

// CSV inválido (formato desconhecido)
const INVALID_CSV = `coluna1,coluna2,coluna3
valor1,valor2,valor3
`;

function makeBuffer(content: string): Buffer {
  return Buffer.from(content, 'utf-8');
}

describe('ImportsService', () => {
  let service: ImportsService;
  let prisma: jest.Mocked<PrismaService>;

  // Fábrica de mock do Prisma
  function buildPrismaMock(overrides: Partial<jest.Mocked<PrismaService>> = {}): jest.Mocked<PrismaService> {
    const mock = {
      importFile: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'import-uuid-1' }),
      },
      categoryRule: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      transaction: {
        findFirst: jest.fn().mockResolvedValue(null),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      statementMetadata: {
        create: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn().mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
        const txMock = {
          statementMetadata: { create: jest.fn().mockResolvedValue({}) },
          transaction: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
        };
        return fn(txMock);
      }),
      ...overrides,
    } as unknown as jest.Mocked<PrismaService>;
    return mock;
  }

  async function buildModule(prismaMock: jest.Mocked<PrismaService>): Promise<ImportsService> {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ImportsService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();
    return module.get<ImportsService>(ImportsService);
  }

  describe('extrato válido', () => {
    beforeEach(async () => {
      prisma = buildPrismaMock();
      service = await buildModule(prisma);
    });

    it('retorna resumo correto para extrato válido', async () => {
      // Arrange
      const buffer = makeBuffer(STATEMENT_CSV);

      // Act
      const result = await service.processImport('extrato.csv', buffer);

      // Assert
      expect(result.type).toBe('statement');
      expect(result.importFileId).toBe('import-uuid-1');
      expect(result.totalRows).toBeGreaterThanOrEqual(0);
      expect(result.duplicates).toBe(0);
      expect(Array.isArray(result.warnings)).toBe(true);
    });

    it('chama prisma.importFile.create com os dados corretos', async () => {
      // Arrange
      const buffer = makeBuffer(STATEMENT_CSV);

      // Act
      await service.processImport('extrato.csv', buffer);

      // Assert
      expect(prisma.importFile.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            filename: 'extrato.csv',
            type: 'statement',
          }),
        }),
      );
    });
  });

  describe('fatura válida', () => {
    beforeEach(async () => {
      prisma = buildPrismaMock();
      service = await buildModule(prisma);
    });

    it('retorna resumo correto para fatura válida', async () => {
      // Arrange
      const buffer = makeBuffer(INVOICE_CSV);

      // Act
      const result = await service.processImport('fatura.csv', buffer);

      // Assert
      expect(result.type).toBe('invoice');
      expect(result.importFileId).toBe('import-uuid-1');
      expect(result.totalRows).toBe(2);
      expect(result.duplicates).toBe(0);
      expect(Array.isArray(result.warnings)).toBe(true);
    });

    it('não cria statement_metadata para fatura', async () => {
      // Arrange
      const buffer = makeBuffer(INVOICE_CSV);
      let statementMetadataCreateCalled = false;
      prisma.$transaction = jest.fn().mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
        const txMock = {
          statementMetadata: {
            create: jest.fn().mockImplementation(() => {
              statementMetadataCreateCalled = true;
              return Promise.resolve({});
            }),
          },
          transaction: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
        };
        return fn(txMock);
      });

      // Act
      await service.processImport('fatura.csv', buffer);

      // Assert
      expect(statementMetadataCreateCalled).toBe(false);
    });
  });

  describe('arquivo duplicado', () => {
    beforeEach(async () => {
      prisma = buildPrismaMock({
        importFile: {
          findUnique: jest.fn().mockResolvedValue({ id: 'existing-uuid' }),
          create: jest.fn(),
        } as unknown as jest.Mocked<PrismaService>['importFile'],
      });
      service = await buildModule(prisma);
    });

    it('lança ConflictException (409) quando o hash já existe', async () => {
      // Arrange
      const buffer = makeBuffer(STATEMENT_CSV);

      // Act & Assert
      await expect(service.processImport('extrato.csv', buffer)).rejects.toThrow(
        ConflictException,
      );
    });

    it('não cria novo registro quando arquivo já foi importado', async () => {
      // Arrange
      const buffer = makeBuffer(STATEMENT_CSV);

      // Act
      await expect(service.processImport('extrato.csv', buffer)).rejects.toThrow();

      // Assert
      expect(prisma.importFile.create).not.toHaveBeenCalled();
    });
  });

  describe('formato inválido', () => {
    beforeEach(async () => {
      prisma = buildPrismaMock();
      service = await buildModule(prisma);
    });

    it('lança UnprocessableEntityException (422) para CSV com formato desconhecido', async () => {
      // Arrange
      const buffer = makeBuffer(INVALID_CSV);

      // Act & Assert
      await expect(service.processImport('desconhecido.csv', buffer)).rejects.toThrow(
        UnprocessableEntityException,
      );
    });

    it('não persiste nada quando o formato é inválido', async () => {
      // Arrange
      const buffer = makeBuffer(INVALID_CSV);

      // Act
      await expect(service.processImport('desconhecido.csv', buffer)).rejects.toThrow();

      // Assert
      expect(prisma.importFile.create).not.toHaveBeenCalled();
    });
  });

  describe('deduplicação de transações', () => {
    it('marca transações como duplicatas quando já existem no banco', async () => {
      // Arrange
      prisma = buildPrismaMock({
        transaction: {
          findFirst: jest.fn().mockResolvedValue({ id: 'existing-tx' }),
          createMany: jest.fn().mockResolvedValue({ count: 0 }),
        } as unknown as jest.Mocked<PrismaService>['transaction'],
      });
      service = await buildModule(prisma);
      const buffer = makeBuffer(INVOICE_CSV);

      // Act
      const result = await service.processImport('fatura.csv', buffer);

      // Assert
      expect(result.duplicates).toBe(result.totalRows);
    });
  });
});
