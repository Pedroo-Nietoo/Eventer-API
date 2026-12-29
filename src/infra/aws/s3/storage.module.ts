import { Module } from '@nestjs/common';
import { StorageService } from './service/storage.service';
import { UploadController } from './controller/upload.controller';
import { OBJECT_STORAGE } from './ports/object-storage.port';

@Module({
  controllers: [UploadController],
  providers: [
    StorageService,
    {
      provide: OBJECT_STORAGE,
      useExisting: StorageService,
    },
  ],
  exports: [StorageService, OBJECT_STORAGE],
})
export class StorageModule {}
