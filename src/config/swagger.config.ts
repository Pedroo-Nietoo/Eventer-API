import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Eventer API')
    .setDescription(
      'API REST para gerenciamento de eventos, descoberta por geolocalização, emissão de ingressos e processamento de pedidos.',
    )
    .setVersion('1.0')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'Opaque Token',
      name: 'Authorization',
      description:
        'Informe o Opaque Bearer Token (phantom token) retornado pelo endpoint de login (resolvido para um JWT interno via Redis).',
      in: 'header',
    })
    .build();

  const document = SwaggerModule.createDocument(app, config);

  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });
}
