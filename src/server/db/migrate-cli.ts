import 'dotenv/config';
import { createDatabase } from './client.js';

const handle = await createDatabase();
console.log(`Міграції PostgreSQL (${handle.dialect}) успішно застосовано.`);
await handle.close();
