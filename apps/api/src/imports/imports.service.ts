import {
  Injectable,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import {
  detectFileType,
  parseStatement,
  parseInvoice,
  normalize,
  NormalizedTransaction,
  CategoryRule,
} from '@c6/csv-parser';
import { PrismaService } from '../prisma/prisma.service';
import { ImportSummary } from './imports.types';

@Injectable()
export class ImportsService {
  constructor(private readonly prisma: PrismaService) {}

  async processImport(filename: string, buffer: Buffer): Promise<ImportSummary> {
    // 4.2 — Calcular SHA-256 e verificar duplicata de arquivo
    const sourceHash = crypto.createHash('sha256').update(buffer).digest('hex');

    const existing = await this.prisma.importFile.findUnique({
      where: { sourceHash },
    });
    if (existing) {
      throw new ConflictException(
        `Arquivo já importado anteriormente (id: ${existing.id}).`,
      );
    }

    // 4.3 — Detectar tipo e fazer parsing
    const content = buffer.toString('utf-8');
    const detection = detectFileType(content);

    if (detection.type === 'unknown') {
      throw new UnprocessableEntityException(
        detection.message ?? 'Formato de arquivo não reconhecido.',
      );
    }

    const fileType = detection.type;

    let parsedData: ReturnType<typeof parseStatement>['data'] | ReturnType<typeof parseInvoice>['data'];
    let parseWarnings: ReturnType<typeof parseStatement>['warnings'];

    if (fileType === 'statement') {
      const result = parseStatement(content);
      parsedData = result.data;
      parseWarnings = result.warnings;
    } else {
      const result = parseInvoice(content);
      parsedData = result.data;
      parseWarnings = result.warnings;
    }

    // Buscar regras de categorização
    const dbRules = await this.prisma.categoryRule.findMany();
    const rules: CategoryRule[] = dbRules.map((r) => ({
      pattern: r.pattern,
      matchType: r.matchType as 'prefix' | 'contains' | 'exact',
      categoryName: r.categoryName,
      priority: r.priority,
    }));

    // Criar registro em import_files primeiro para obter o ID real
    const importFile = await this.prisma.importFile.create({
      data: {
        filename,
        type: fileType,
        sourceHash,
      },
    });

    // Normalizar com o ID real
    const { transactions: normalized, warnings: normalizeWarnings } = normalize(
      parsedData,
      fileType,
      rules,
      importFile.id,
    );

    // Coletar todos os warnings (parsing + normalização)
    const allWarnings = [
      ...parseWarnings.map((w) => w.message),
      ...normalizeWarnings.map((w) => w.message),
    ];

    // 4.4 — Deduplicação de transações
    const transactionsWithDuplicateFlag = await this.markDuplicates(normalized);

    const duplicateCount = transactionsWithDuplicateFlag.filter((t) => t.isDuplicate).length;

    // 4.5 — Persistência em transação de banco
    await this.prisma.$transaction(async (tx) => {
      // INSERT statement_metadata (apenas se extrato)
      if (fileType === 'statement') {
        const statementData = parsedData as ReturnType<typeof parseStatement>['data'];
        const meta = statementData.metadata;
        await tx.statementMetadata.create({
          data: {
            importFileId: importFile.id,
            agency: meta.agency ?? null,
            account: meta.account ?? null,
            generatedAt: meta.generatedAt ? new Date(meta.generatedAt) : null,
            periodStart: meta.periodStart ? new Date(meta.periodStart) : null,
            periodEnd: meta.periodEnd ? new Date(meta.periodEnd) : null,
          },
        });
      }

      // INSERT transactions em batch
      if (transactionsWithDuplicateFlag.length > 0) {
        await tx.transaction.createMany({
          data: transactionsWithDuplicateFlag.map((t) => ({
            importFileId: t.importFileId,
            source: t.source,
            date: t.date,
            accountingDate: t.accountingDate ?? null,
            title: t.title ?? null,
            description: t.description,
            amount: t.amount,
            type: t.type,
            balance: t.balance ?? null,
            cardLast4: t.cardLast4 ?? null,
            categoryAuto: t.categoryAuto ?? null,
            installmentCurrent: t.installmentCurrent ?? null,
            installmentTotal: t.installmentTotal ?? null,
            amountUsd: t.amountUsd ?? null,
            exchangeRate: t.exchangeRate ?? null,
            isInvoicePayment: t.isInvoicePayment,
            isDuplicate: t.isDuplicate,
          })),
        });
      }
    });

    // 4.6 — Retornar resumo
    return {
      importFileId: importFile.id,
      type: fileType,
      totalRows: transactionsWithDuplicateFlag.length,
      duplicates: duplicateCount,
      warnings: allWarnings,
    };
  }

  private async markDuplicates(
    transactions: NormalizedTransaction[],
  ): Promise<NormalizedTransaction[]> {
    const result: NormalizedTransaction[] = [];

    for (const tx of transactions) {
      const existing = await this.prisma.transaction.findFirst({
        where: {
          date: tx.date,
          description: tx.description,
          amount: tx.amount,
          source: tx.source,
          isDuplicate: false,
        },
      });

      result.push({ ...tx, isDuplicate: existing !== null });
    }

    return result;
  }
}
