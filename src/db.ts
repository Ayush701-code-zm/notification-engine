import "dotenv/config";
import knex, { type Knex } from "knex";

const config: Knex.Config = {
  client: "mysql2",
  connection: {
    host: process.env.DB_HOST ?? "127.0.0.1",
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? "root",
    password: process.env.DB_PASSWORD ?? "root",
    database: process.env.DB_NAME ?? "notification_engine",
  },
  pool: {
    min: 2,
    max: 10,
  },
};

export const db = knex(config);

export async function verifyDatabaseConnection(): Promise<void> {
  await db.raw("SELECT 1");
  console.log("MySQL pool connected");
}

export async function closeDatabaseConnection(): Promise<void> {
  await db.destroy();
}
