export interface CategoryDto {
  id: string;
  name: string;
  parentCategoryIds: string[];
  createdAt: string;
}

export interface CategoryRuleDto {
  id: string;
  pattern: string;
  matchType: 'prefix' | 'contains' | 'exact';
  categoryName: string;
  priority: number;
  createdAt: string;
}

export interface CreateCategoryDto {
  name: string;
  parentCategoryIds?: string[];
}

export interface CreateCategoryRuleDto {
  pattern: string;
  matchType: 'prefix' | 'contains' | 'exact';
  categoryName: string;
  priority?: number;
}

export interface CategoryRuleWithRecalcResult {
  rule: CategoryRuleDto;
  recategorized: number;
}
