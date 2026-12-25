import { buildApp } from './app';
import { loadConfig } from './config';

declare const __VERSION__: string;

const fail = (e: unknown) => {
  console.error((e as Error).message);
  process.exit(1);
};

try {
  const cfg = loadConfig();
  const app = await buildApp(cfg, { version: __VERSION__ });
  let stopping = false;
  const stop = (signal: string) => {
    if (stopping) return;
    stopping = true;
    app.ctx.log.info({ signal }, 'stopping');
    setTimeout(() => process.exit(1), 10_000).unref();
    app.close().then(() => process.exit(0), fail);
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
  await app.server.listen({ host: cfg.HOST, port: cfg.PORT });
  app.ctx.log.info({ env: cfg.APP_ENV, version: __VERSION__, registration: cfg.REGISTRATION }, 'ONYVIQ ready');
} catch (e) {
  fail(e);
}
