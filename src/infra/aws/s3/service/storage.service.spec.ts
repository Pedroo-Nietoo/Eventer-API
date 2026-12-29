import { Test, TestingModule } from '@nestjs/testing';
import { StorageService } from './storage.service';
import { ConfigService } from '@nestjs/config';
import { AllowedFolders } from '@common/dtos/generate-upload-url.dto';
import { S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { InternalServerErrorException, Logger } from '@nestjs/common';
import * as uuid from 'uuid';

jest.mock('@aws-sdk/client-s3');
jest.mock('@aws-sdk/s3-presigned-post');
jest.mock('uuid');

describe('StorageService', () => {
 let service: StorageService;
 let configService: ConfigService;

 const mockEnvConfig: Record<string, string> = {
  AWS_S3_BUCKET_NAME: 'eventer-api-bucket',
  AWS_CLOUDFRONT_URL: 'https://cdn.eventerapi.com/',
  AWS_REGION: 'us-east-1',
  AWS_ACCESS_KEY_ID: 'fake-access-key',
  AWS_SECRET_ACCESS_KEY: 'fake-secret-key',
 };

 const mockConfigService = {
  getOrThrow: jest.fn((key: string) => mockEnvConfig[key]),
 };

 beforeEach(async () => {
  const module: TestingModule = await Test.createTestingModule({
   providers: [
    StorageService,
    {
     provide: ConfigService,
     useValue: mockConfigService,
    },
   ],
  }).compile();

  service = module.get<StorageService>(StorageService);
  configService = module.get<ConfigService>(ConfigService);

  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => { });
 });

 afterEach(() => {
  jest.clearAllMocks();
 });

 it('deve estar definido', () => {
  expect(service).toBeDefined();
 });

 describe('generatePresignedUrl', () => {
  const fileName = 'foto-perfil.jpeg';
  const contentType = 'image/jpeg';
  const folder = AllowedFolders.USERS;
  const fakeUuid = '1234abcd-5678-efgh';
  const fakePresignedData = {
   url: 'https://s3.amazonaws.com/eventer-api-bucket',
   fields: { key: `users/${fakeUuid}.jpeg`, policy: 'base64', signature: 'xyz' },
  };

  it('deve gerar a presigned POST e a URL final do CloudFront corretamente', async () => {
   (uuid.v4 as jest.Mock).mockReturnValue(fakeUuid);
   (createPresignedPost as jest.Mock).mockResolvedValue(fakePresignedData);

   const result = await service.generatePresignedUrl(fileName, contentType, folder);

   expect(uuid.v4).toHaveBeenCalled();

   expect(result.finalUrl).toBe(`https://cdn.eventerapi.com/users/${fakeUuid}.jpeg`);
   expect(result.presignedUrl).toBe(fakePresignedData.url);
   expect(result.fields).toEqual(fakePresignedData.fields);

   expect(createPresignedPost).toHaveBeenCalledWith(
    expect.any(S3Client),
    expect.objectContaining({
     Bucket: 'eventer-api-bucket',
     Key: `users/${fakeUuid}.jpeg`,
     Expires: 300,
    })
   );
  });

  it('deve formatar corretamente a URL se o CloudFront não tiver barra no final', async () => {
   mockEnvConfig['AWS_CLOUDFRONT_URL'] = 'https://cdn.eventerapi.com';
   const newService = new StorageService(configService);

   (uuid.v4 as jest.Mock).mockReturnValue(fakeUuid);
   (createPresignedPost as jest.Mock).mockResolvedValue(fakePresignedData);

   const result = await newService.generatePresignedUrl('banner.png', 'image/png', AllowedFolders.EVENTS);

   expect(result.finalUrl).toBe(`https://cdn.eventerapi.com/events/${fakeUuid}.png`);
   mockEnvConfig['AWS_CLOUDFRONT_URL'] = 'https://cdn.eventerapi.com/';
  });

  it('deve capturar erros do SDK da AWS e lançar InternalServerErrorException', async () => {
   const awsError = new Error('CredentialsError: Missing AWS access key');
   (createPresignedPost as jest.Mock).mockRejectedValue(awsError);

   await expect(
    service.generatePresignedUrl(fileName, contentType, folder)
   ).rejects.toThrow(InternalServerErrorException);

   expect(Logger.prototype.error).toHaveBeenCalledWith('Erro ao gerar presigned post na AWS:', awsError);
  });
 });
});