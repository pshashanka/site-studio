import 'dotenv/config';
import { openDb, resetDb } from '../src/server/db';

const db = openDb();
resetDb(db);
console.log('Database reset to the Maple Street Bakery seed.');
