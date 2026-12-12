// Creates the database named in DB_NAME if it does not exist.
import mysql from 'mysql2/promise';
import { config } from '../src/config.js';

const { database, ...conn } = config.db;
if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error(`Invalid DB_NAME: ${database}`);
const c = await mysql.createConnection(conn);
await c.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
await c.end();
console.log(`Database "${database}" is ready.`);
