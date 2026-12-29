import { Controller, Inject, Post, Body } from '@nestjs/common';
import { GenerateUploadUrlDto } from '@common/dtos/generate-upload-url.dto';
import { SwaggerUploadController as Doc } from './upload.swagger';
import {
  OBJECT_STORAGE,
  type ObjectStorage,
} from '@infra/aws/s3/ports/object-storage.port';

@Doc.Main()
@Controller('uploads')
export class UploadController {
  constructor(
    @Inject(OBJECT_STORAGE)
    private readonly objectStorage: ObjectStorage,
  ) {}

  @Doc.GetPresignedUrl()
  @Post('presigned-url')
  async getPresignedUrl(@Body() body: GenerateUploadUrlDto) {
    return this.objectStorage.generatePresignedUrl(
      body.fileName,
      body.contentType,
      body.folder,
    );
  }
}
