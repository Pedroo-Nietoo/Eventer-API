import {
  WinstonModuleAsyncOptions,
  utilities as nestWinstonUtilities,
} from 'nest-winston';
import * as winston from 'winston';
import CloudWatchTransport from 'winston-cloudwatch';
import { ConfigService } from '@nestjs/config';

interface LogInfo {
  level: string;
  message: string;
  context?: string;
  stack?: string;
}

export const loggerConfigAsync: WinstonModuleAsyncOptions = {
  inject: [ConfigService],
  useFactory: (configService: ConfigService) => {
    const isCloudWatchSilent =
      configService.get<string>('AWS_CLOUDWATCH_SILENT') === 'true';
    const awsRegion = configService.get<string>('AWS_REGION');
    const awsAccessKeyId = configService.get<string>('AWS_ACCESS_KEY_ID');
    const awsSecretAccessKey = configService.get<string>(
      'AWS_SECRET_ACCESS_KEY',
    );
    const hasAwsCredentials = Boolean(
      awsRegion && awsAccessKeyId && awsSecretAccessKey,
    );

    const transports: winston.transport[] = [
      new winston.transports.Console({
        format: winston.format.combine(
          winston.format.timestamp(),
          nestWinstonUtilities.format.nestLike('Eventer API', {
            colors: true,
          }),
        ),
      }),
    ];

    if (!isCloudWatchSilent && hasAwsCredentials) {
      transports.push(
        new CloudWatchTransport({
          name: 'CloudWatch',
          logGroupName:
            configService.get<string>('AWS_CLOUDWATCH_LOG_GROUP') ||
            'eventer-api-logs',
          logStreamName: `api-${configService.get<string>('NODE_ENV') || 'development'}`,
          retentionInDays:
            Number(configService.get('AWS_CLOUDWATCH_LOG_RETENTION_DAYS')) || 1,
          errorHandler: (err: unknown) => {
            console.error('Erro no CloudWatch:', err);
          },
          uploadRate: 1000,
          awsOptions: {
            region: awsRegion,
            credentials: {
              accessKeyId: awsAccessKeyId as string,
              secretAccessKey: awsSecretAccessKey as string,
            },
          },

          messageFormatter: (info: LogInfo) => {
            let parsedMessage: Record<string, unknown> = {};

            try {
              parsedMessage = JSON.parse(info.message) as Record<
                string,
                unknown
              >;
            } catch {
              parsedMessage = { message: info.message };
            }

            const finalLog: Record<string, unknown> = {
              level: info.level,
              context: info.context,
              ...parsedMessage,
            };

            if (info.stack) {
              finalLog.stack = info.stack;
            }

            return JSON.stringify(finalLog);
          },
        }),
      );
    }

    return { transports };
  },
};
