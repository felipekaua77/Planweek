const fs = require('fs');
const path = require('path');
const BancoMemoriaJS = require('./bancoMemoria');

/**
 * Abre (ou cria) o banco SQLite e aplica o esquema.
 * Use ':memory:' nos testes de integração para não tocar no banco real (RNF-SUP-04).
 * Caso o binário C++ do better-sqlite3 falhe em ambiente serverless (ex.: incompatibilidade
 * de GLIBC no container AWS Lambda do Netlify), faz fallback automático para BancoMemoriaJS.
 */
function abrirBanco(caminho = process.env.DB_PATH || path.join(__dirname, '..', '..', 'data', 'planweek.db')) {
  try {
    // eslint-disable-next-line global-require
    const Database = require('better-sqlite3');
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
  } catch (erroNativo) {
    // eslint-disable-next-line no-console
    console.warn('[Planweek DB] Fallback para motor em memória JS puro (serverless):', erroNativo.message);
    return new BancoMemoriaJS();
  }
}

module.exports = { abrirBanco, BancoMemoriaJS };
