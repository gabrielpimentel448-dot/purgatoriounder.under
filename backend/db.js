const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://purgatorio:purgatorio_secret@postgres:5432/purgatorio_under',
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false
});

async function initDatabase() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);
  console.log('[DB] PostgreSQL inicializado (pastas vazias prontas para criação).');
}

module.exports = { pool, initDatabase };
