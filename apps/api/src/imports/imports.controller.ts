import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ImportsService } from './imports.service';
import { ImportSummary } from './imports.types';

@Controller('imports')
export class ImportsController {
  constructor(private readonly importsService: ImportsService) {}

  @Post()
  @UseInterceptors(FileInterceptor('file'))
  async uploadFile(
    @UploadedFile() file: Express.Multer.File,
  ): Promise<ImportSummary> {
    if (!file) {
      throw new BadRequestException('Nenhum arquivo enviado. Use o campo "file" no multipart/form-data.');
    }
    return this.importsService.processImport(file.originalname, file.buffer);
  }
}
