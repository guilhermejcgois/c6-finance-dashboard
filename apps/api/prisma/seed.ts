import { PrismaClient, MatchType } from '@prisma/client';

const prisma = new PrismaClient();

// Regras de categorização padrão baseadas nos padrões do C6 Bank
const defaultRules: Array<{
  pattern: string;
  matchType: MatchType;
  categoryName: string;
  priority: number;
}> = [
  { pattern: 'C6TAG PEDAGIO',        matchType: 'prefix',  categoryName: 'Transporte/Pedágio',        priority: 100 },
  { pattern: 'C6TAG ESTACIONAMENTO', matchType: 'prefix',  categoryName: 'Transporte/Estacionamento', priority: 100 },
  { pattern: 'PGTO FAT CARTAO',      matchType: 'prefix',  categoryName: 'Pagamento de Fatura',       priority: 100 },
  { pattern: 'Pix enviado',          matchType: 'prefix',  categoryName: 'Transferência/Pix',         priority: 50  },
  { pattern: 'Pix recebido',         matchType: 'prefix',  categoryName: 'Receita/Pix',               priority: 50  },
  { pattern: 'Boleto',               matchType: 'exact',   categoryName: 'Pagamento/Boleto',          priority: 50  },
  { pattern: 'RECEBIMENTO DE TED',   matchType: 'prefix',  categoryName: 'Receita/TED',               priority: 50  },
  { pattern: 'ENVIO DE TED',         matchType: 'prefix',  categoryName: 'Transferência/TED',         priority: 50  },
  { pattern: 'JUROS',                matchType: 'prefix',  categoryName: 'Encargos/Juros',            priority: 50  },
  { pattern: 'IOF',                  matchType: 'prefix',  categoryName: 'Encargos/IOF',              priority: 50  },
  { pattern: 'SEGURO',               matchType: 'prefix',  categoryName: 'Serviços/Seguro',           priority: 50  },
];

async function main() {
  console.log('Iniciando seed das regras de categorização...');

  let criadas = 0;
  let atualizadas = 0;

  for (const rule of defaultRules) {
    const existing = await prisma.categoryRule.findFirst({
      where: {
        pattern: rule.pattern,
        matchType: rule.matchType,
        categoryName: rule.categoryName,
      },
    });

    if (existing) {
      await prisma.categoryRule.update({
        where: { id: existing.id },
        data: { priority: rule.priority },
      });
      atualizadas++;
    } else {
      await prisma.categoryRule.create({ data: rule });
      criadas++;
    }
  }

  console.log(`Seed concluído: ${criadas} regras criadas, ${atualizadas} atualizadas.`);
}

main()
  .catch((error) => {
    console.error('Erro durante o seed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
