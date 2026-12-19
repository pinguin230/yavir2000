import 'dotenv/config';
import { createDatabase } from './db/client.js';
import { createDefaultTokenVerifier } from './auth/verifier.js';
import { buildApp } from './app.js';
import { seedDemoDataIfEmpty } from './db/seed.js';

async function main() {
  const port = Number(process.env.PORT ?? 3001);
  const host = process.env.HOST ?? '0.0.0.0';
  const allowedEmails = (process.env.ALLOWED_EMAILS ?? 'admin@security.ua')
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);

  const dbHandle = await createDatabase();
  if (process.env.AUTO_SEED_DEMO !== 'false') {
    await seedDemoDataIfEmpty(dbHandle.db);
  }

  const tokenVerifier = createDefaultTokenVerifier();
  const app = await buildApp({
    db: dbHandle.db,
    tokenVerifier,
    allowedEmails,
    serveStaticClient: true,
  });

  const shutdown = async () => {
    await app.close();
    await dbHandle.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port, host });
  console.log(
    `[ukraine-security-map] API запущено на http://${host === '0.0.0.0' ? 'localhost' : host}:${port} (DB: ${dbHandle.dialect}, Auth: ${tokenVerifier.mode})`,
  );
}

main().catch((err) => {
  console.error('Помилка запуску сервера:', err);
  process.exit(1);
});
