import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { ImportsModule } from './imports/imports.module';
import { TransactionsModule } from './transactions/transactions.module';
import { CategoriesModule } from './categories/categories.module';
import { AnalyticsModule } from './analytics/analytics.module';

@Module({
  imports: [PrismaModule, ImportsModule, TransactionsModule, CategoriesModule, AnalyticsModule],
  controllers: [],
  providers: [],
})
export class AppModule {}
