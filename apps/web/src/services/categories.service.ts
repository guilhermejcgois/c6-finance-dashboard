import type {
  CategoryDto,
  CreateCategoryDto,
  CategoryRuleDto,
  CreateCategoryRuleDto,
  CategoryRuleWithRecalcResult,
} from '@c6/shared';
import { api } from './api';

export async function getCategories(): Promise<CategoryDto[]> {
  return api.request<CategoryDto[]>('/categories');
}

export async function createCategory(data: CreateCategoryDto): Promise<CategoryDto> {
  return api.request<CategoryDto>('/categories', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function getCategoryRules(): Promise<CategoryRuleDto[]> {
  return api.request<CategoryRuleDto[]>('/category-rules');
}

export async function createCategoryRule(
  data: CreateCategoryRuleDto
): Promise<CategoryRuleWithRecalcResult> {
  return api.request<CategoryRuleWithRecalcResult>('/category-rules', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateCategoryRule(
  id: string,
  data: CreateCategoryRuleDto
): Promise<CategoryRuleWithRecalcResult> {
  return api.request<CategoryRuleWithRecalcResult>(`/category-rules/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}
