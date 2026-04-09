import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Body,
  BadRequestException,
} from '@nestjs/common';
import { CategoriesService } from './categories.service';
import {
  CategoryDto,
  CategoryRuleDto,
  CreateCategoryDto,
  CreateCategoryRuleDto,
  CategoryRuleWithRecalcResult,
} from './categories.dto';

const VALID_MATCH_TYPES = ['prefix', 'contains', 'exact'] as const;

@Controller()
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  // ─── Categorias personalizadas ───────────────────────────────────────────────

  @Get('categories')
  async findAllCategories(): Promise<CategoryDto[]> {
    return this.categoriesService.findAllCategories();
  }

  @Post('categories')
  async createCategory(@Body() body: CreateCategoryDto): Promise<CategoryDto> {
    if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
      throw new BadRequestException('O campo "name" é obrigatório.');
    }
    return this.categoriesService.createCategory({
      name: body.name.trim(),
      parentCategoryIds: body.parentCategoryIds ?? [],
    });
  }

  // ─── Regras de categorização ─────────────────────────────────────────────────

  @Get('category-rules')
  async findAllRules(): Promise<CategoryRuleDto[]> {
    return this.categoriesService.findAllRules();
  }

  @Post('category-rules')
  async createRule(
    @Body() body: CreateCategoryRuleDto,
  ): Promise<CategoryRuleWithRecalcResult> {
    this.validateRuleBody(body);
    return this.categoriesService.createRule(body);
  }

  @Put('category-rules/:id')
  async updateRule(
    @Param('id') id: string,
    @Body() body: CreateCategoryRuleDto,
  ): Promise<CategoryRuleWithRecalcResult> {
    this.validateRuleBody(body);
    return this.categoriesService.updateRule(id, body);
  }

  // ─── Validação ───────────────────────────────────────────────────────────────

  private validateRuleBody(body: CreateCategoryRuleDto): void {
    if (!body.pattern || typeof body.pattern !== 'string' || !body.pattern.trim()) {
      throw new BadRequestException('O campo "pattern" é obrigatório.');
    }
    if (!VALID_MATCH_TYPES.includes(body.matchType)) {
      throw new BadRequestException(
        `O campo "matchType" deve ser um de: ${VALID_MATCH_TYPES.join(', ')}.`,
      );
    }
    if (!body.categoryName || typeof body.categoryName !== 'string' || !body.categoryName.trim()) {
      throw new BadRequestException('O campo "categoryName" é obrigatório.');
    }
  }
}
