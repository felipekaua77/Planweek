const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

/**
 * Abre (ou cria) o banco SQLite e aplica o esquema.
 * Use ':memory:' nos testes de integração para não tocar no banco real (RNF-SUP-04).
 */
function abrirBanco(caminho = process.env.DB_PATH || path.join(__dirname, '..', '..', 'data', 'planweek.db')) {
  if (caminho !== ':memory:') {
    fs.mkdirSync(path.dirname(caminho), { recursive: true });
  }
  const db = new Database(caminho);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON');
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schema);
  return db;
}

module.exports = { abrirBanco };
