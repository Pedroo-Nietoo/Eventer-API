import { AllowedFolders } from '@common/dtos/generate-upload-url.dto';

/**
 * Token de injeção de dependência para o provedor de armazenamento de objetos.
 */
export const OBJECT_STORAGE = Symbol('OBJECT_STORAGE');

export interface PresignedUploadResult {
  presignedUrl: string;
  fields: Record<string, string>;
  finalUrl: string;
}

/**
 * Porta (DIP) para geração de URLs pré-assinadas de upload de objetos.
 */
export interface ObjectStorage {
  generatePresignedUrl(
    fileName: string,
    contentType: string,
    folder: AllowedFolders,
  ): Promise<PresignedUploadResult>;
}
