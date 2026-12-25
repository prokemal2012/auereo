import mysql from 'mysql2/promise';

const required = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'];
const missing = required.filter(name => !process.env[name]);

if (missing.length) {
  console.error(`Missing database settings: ${missing.join(', ')}`);
  process.exitCode = 1;
} else {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ...(process.env.DB_SSL === 'true' ? { ssl: { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' } } : {})
  });

  try {
    const [rows] = await connection.query('SELECT DATABASE() AS database_name, VERSION() AS database_version');
    console.log(JSON.stringify({ ok: true, ...rows[0] }));
  } finally {
    await connection.end();
  }
}
