import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './database/prisma';
import { startDailyWhatsAppScheduler } from './modules/whatsapp/whatsapp.service';

const app = createApp();

const server = app.listen(env.PORT, env.HOST, () => {
  logger.info(
    { host: env.HOST, port: env.PORT, env: env.NODE_ENV },
    `RestaurantOS backend listening on ${env.HOST}:${env.PORT}`,
  );
  if (env.NODE_ENV !== 'production') {
    logger.info(`Swagger docs available at http://localhost:${env.PORT}/api/v1/docs`);
  }
  if (env.NODE_ENV !== 'test') {
    startDailyWhatsAppScheduler();
  }
});

let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  logger.info({ signal }, 'Graceful shutdown initiated');

  server.close(async (err) => {
    if (err) {
      logger.error({ err }, 'Error closing HTTP server');
      process.exit(1);
    }

    try {
      await prisma.$disconnect();
      logger.info('Database connection closed cleanly');
      process.exit(0);
    } catch (disconnectErr) {
      logger.error({ err: disconnectErr }, 'Error disconnecting Prisma');
      process.exit(1);
    }
  });

  // Force exit if shutdown takes longer than 10 seconds
  setTimeout(() => {
    logger.error('Forced shutdown due to timeout');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error({ reason }, 'Unhandled promise rejection');
});

process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'Uncaught exception');
  void shutdown('uncaughtException');
});
