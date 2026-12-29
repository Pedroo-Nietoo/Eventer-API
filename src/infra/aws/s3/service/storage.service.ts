import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { v4 as uuidv4 } from 'uuid';
import * as path from 'node:path';
import { AllowedFolders } from '@common/dtos/generate-upload-url.dto';
import {
  ObjectStorage,
  PresignedUploadResult,
} from '../ports/object-storage.port';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

@Injectable()
export class StorageService implements ObjectStorage {
  private readonly logger = new Logger(StorageService.name);
  private readonly s3Client: S3Client;
  private readonly bucketName: string;
  private readonly cloudFrontUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.bucketName =
      this.configService.getOrThrow<string>('AWS_S3_BUCKET_NAME');

    this.cloudFrontUrl =
      this.configService.getOrThrow<string>('AWS_CLOUDFRONT_URL');

    this.s3Client = new S3Client({
      region: this.configService.getOrThrow<string>('AWS_REGION'),
      credentials: {
        accessKeyId: this.configService.getOrThrow<string>('AWS_ACCESS_KEY_ID'),
        secretAccessKey: this.configService.getOrThrow<string>(
          'AWS_SECRET_ACCESS_KEY',
        ),
      },
    });
  }

  async generatePresignedUrl(
    fileName: string,
    contentType: string,
    folder: AllowedFolders,
  ): Promise<PresignedUploadResult> {
    try {
      const extension = path.extname(fileName).toLowerCase();
      const uniqueFileName = `${folder}/${uuidv4()}${extension}`;

      const { url, fields } = await createPresignedPost(this.s3Client, {
        Bucket: this.bucketName,
        Key: uniqueFileName,
        Conditions: [
          ['content-length-range', 1, MAX_FILE_SIZE_BYTES],
          ['eq', '$Content-Type', contentType],
        ],
        Fields: {
          'Content-Type': contentType,
        },
        Expires: 300,
      });

      const cleanCloudFrontUrl = this.cloudFrontUrl.replace(/\/$/, '');
      const finalUrl = `${cleanCloudFrontUrl}/${uniqueFileName}`;

      return {
        presignedUrl: url,
        fields,
        finalUrl,
      };
    } catch (error) {
      this.logger.error('Erro ao gerar presigned post na AWS:', error);

      throw new InternalServerErrorException(
        'Erro ao gerar URL de upload temporária segura',
      );
    }
  }
}
