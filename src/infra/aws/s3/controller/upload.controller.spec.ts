import { Test, TestingModule } from '@nestjs/testing';
import { UploadController } from './upload.controller';
import {
  OBJECT_STORAGE,
  type ObjectStorage,
} from '@infra/aws/s3/ports/object-storage.port';

describe('UploadController', () => {
  let controller: UploadController;
  let storageService: ObjectStorage;

  const mockStorageService = { generatePresignedUrl: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UploadController],
      providers: [
        { provide: OBJECT_STORAGE, useValue: mockStorageService },
      ],
    }).compile();

    controller = module.get<UploadController>(UploadController);
    storageService = module.get<ObjectStorage>(OBJECT_STORAGE);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getPresignedUrl', () => {
    it('deve chamar StorageService.generatePresignedUrl com os parâmetros corretos', async () => {
      const dto: any = {
        fileName: 'test-file.jpg',
        contentType: 'image/jpeg',
        folder: 'events'
      };
      const expectedResult: any = {
        presignedUrl: 'https://s3.amazonaws.com/presigned-url-mock',
        fields: { key: 'events/mock.jpg', policy: 'xyz' },
        finalUrl: 'https://cloudfront.net/events/mock.jpg'
      };

      mockStorageService.generatePresignedUrl.mockResolvedValue(expectedResult);

      const result = await controller.getPresignedUrl(dto);

      expect(storageService.generatePresignedUrl).toHaveBeenCalledWith(
        dto.fileName,
        dto.contentType,
        dto.folder,
      );
      expect(result).toEqual(expectedResult);
    });
  });
});