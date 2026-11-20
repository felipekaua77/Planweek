const fs = require('fs');
const path = require('path');

/** Carrega variáveis do arquivo .env (sem dependências externas). */
function carregarEnv(arquivo = path.join(__dirname, '..', '..', '.env')) {
  if (!fs.existsSync(arquivo)) return;
  for (const linha of fs.readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

carregarEnv();

module.exports = {
  porta: Number(process.env.PORT) || 3000,
  caminhoBanco: process.env.DB_PATH || path.join(__dirname, '..', '..', 'data', 'planweek.db'),
  segredoSessao: process.env.SESSION_SECRET || 'planweek-dev-troque-este-segredo',
  cookieSeguro: process.env.COOKIE_SECURE === 'true',
};
