import type {
  MonthlyTotalsDto,
  CategoryDistributionDto,
  FutureCommitmentsDto,
  ProjectionDto,
} from '@c6/shared';

import { api } from './api';

export interface AnalyticsParams {
  from?: string;
  to?: string;
  source?: string;
  card?: string;
}

export async function getMonthlyTotals(): Promise<MonthlyTotalsDto[]> {
  return api.request<MonthlyTotalsDto[]>('/analytics/monthly');
}

export async function getCategoryDistribution(
  params?: AnalyticsParams
): Promise<CategoryDistributionDto[]> {
  const query = new URLSearchParams();

  if (params?.from) query.set('from', params.from);
  if (params?.to) query.set('to', params.to);
  if (params?.source) query.set('source', params.source);
  if (params?.card) query.set('card', params.card);

  const qs = query.toString();
  return api.request<CategoryDistributionDto[]>(`/analytics/by-category${qs ? `?${qs}` : ''}`);
}

export async function getFutureCommitments(): Promise<FutureCommitmentsDto[]> {
  return api.request<FutureCommitmentsDto[]>('/analytics/future-commitments');
}

export async function getProjection(): Promise<ProjectionDto> {
  return api.request<ProjectionDto>('/analytics/projection');
}
