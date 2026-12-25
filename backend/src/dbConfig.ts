import { Pool } from 'pg';
import { createClient } from 'redis';
import dotenv from 'dotenv';

dotenv.config();

export const pool = new Pool(
    process.env.DATABASE_URL
        ? { connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } }
        : {
              user: 'gaming_admin',
              host: 'localhost',
              database: 'crypto_gaming',
              password: 'strong_password_123',
              port: 5432,
          }
);

export const redis = createClient(
    process.env.REDIS_URL ? { url: process.env.REDIS_URL } : undefined
);
