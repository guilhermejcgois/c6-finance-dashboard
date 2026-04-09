export interface MonthlyTotalsDto {
  month: string; // "2025-01"
  totalCredit: number;
  totalDebit: number;
}

export interface CategoryDistributionDto {
  category: string;
  total: number;
  percentage: number;
}

export interface FutureCommitmentsDto {
  month: string; // "2025-06"
  total: number;
  byCard: { cardLast4: string; total: number }[];
}

export interface ProjectionBySourceDto {
  projected: number;
  realized: number;
}

export interface ProjectionDto {
  projectedTotal: number;
  realizedTotal: number;
  percentRealized: number;
  alertThresholdReached: boolean;
  monthsUsed: number;
  bySource: {
    invoice: ProjectionBySourceDto;
    statement: ProjectionBySourceDto;
  };
}

export interface GetByCategoryQuery {
  from?: string;
  to?: string;
  source?: string;
  card?: string;
}

export interface HealthDto {
  status: string;
  db: string;
}
