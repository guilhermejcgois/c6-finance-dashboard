import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { HealthController } from './health.controller';

@Module({
  controllers: [AnalyticsController, HealthController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
