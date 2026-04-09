import {
  Controller,
  Get,
  Patch,
  Param,
  Body,
  Query,
  BadRequestException,
} from '@nestjs/common';
import { TransactionsService } from './transactions.service';
import {
  TransactionListResponse,
  TransactionDto,
  GetTransactionsQuery,
  UpdateCategoryBody,
} from './transactions.dto';

@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Get()
  async findAll(@Query() query: GetTransactionsQuery): Promise<TransactionListResponse> {
    return this.transactionsService.findAll(query);
  }

  @Patch(':id/category')
  async updateCategory(
    @Param('id') id: string,
    @Body() body: UpdateCategoryBody,
  ): Promise<TransactionDto> {
    if (!body.categoryName || typeof body.categoryName !== 'string') {
      throw new BadRequestException('O campo "categoryName" é obrigatório.');
    }
    return this.transactionsService.updateCategory(id, body.categoryName.trim());
  }
}
