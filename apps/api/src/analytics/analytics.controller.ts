import { Controller, Get, Query } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import {
  MonthlyTotalsDto,
  CategoryDistributionDto,
  FutureCommitmentsDto,
  ProjectionDto,
  GetByCategoryQuery,
} from './analytics.dto';

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('monthly')
  async getMonthlyTotals(): Promise<MonthlyTotalsDto[]> {
    return this.analyticsService.getMonthlyTotals();
  }

  @Get('by-category')
  async getCategoryDistribution(
    @Query() query: GetByCategoryQuery,
  ): Promise<CategoryDistributionDto[]> {
    return this.analyticsService.getCategoryDistribution(query);
  }

  @Get('future-commitments')
  async getFutureCommitments(): Promise<FutureCommitmentsDto[]> {
    return this.analyticsService.getFutureCommitments();
  }

  @Get('projection')
  async getProjection(): Promise<ProjectionDto> {
    return this.analyticsService.getProjection();
  }
}
