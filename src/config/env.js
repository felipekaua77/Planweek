const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SEGREDOS_PADRAO_INSEGUROS = new Set([
  '',
  'troque-este-segredo',
  'planweek-dev',
  'planweek-dev-troque-este-segredo',
]);

/** Carrega variáveis do arquivo .env (sem dependências externas). */
function carregarEnv(arquivo = path.join(__dirname, '..', '..', '.env')) {
  if (!fs.existsSync(arquivo)) return;
  for (const linha of fs.readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim();
  }
}

/**
 * Valida e obtém o segredo de assinatura de sessão (RNF-SEG-02).
 * - Em produção (NODE_ENV=production), exige segredo explícito >= 32 caracteres.
 * - Fora de produção, se não configurado ou se mantido com o placeholder do .env.example,
 *   gera um segredo aleatório de 256 bits (nunca usa string fixa previsível no código).
 */
function obterSegredoSessao(segredo = process.env.SESSION_SECRET, ambiente = process.env.NODE_ENV) {
  const valor = typeof segredo === 'string' ? segredo.trim() : '';
  const inseguro = SEGREDOS_PADRAO_INSEGUROS.has(valor) || valor.length < 32;

  if (ambiente === 'production' && inseguro) {
    throw new Error(
      '[Planweek Segurança] Em produção (NODE_ENV=production), defina a variável SESSION_SECRET com pelo menos 32 caracteres aleatórios.'
    );
  }

  if (inseguro) {
    const sementeAmbiente =
      process.env.SITE_ID || process.env.URL || process.env.DEPLOY_PRIME_URL || __dirname;
    return crypto.createHmac('sha256', 'planweek-serverless-secret-v1').update(String(sementeAmbiente)).digest('hex');
  }
  return valor;
}

carregarEnv();

const ambiente = process.env.NODE_ENV || 'development';
const cookieSeguro = process.env.COOKIE_SECURE === 'true' || ambiente === 'production';
const trustProxy =
  process.env.TRUST_PROXY !== undefined
    ? process.env.TRUST_PROXY === 'true' || Number(process.env.TRUST_PROXY) || false
    : cookieSeguro;

module.exports = {
  ambiente,
  porta: Number(process.env.PORT) || 3000,
  caminhoBanco: process.env.DB_PATH || path.join(__dirname, '..', '..', 'data', 'planweek.db'),
  segredoSessao: obterSegredoSessao(),
  cookieSeguro,
  trustProxy,
  obterSegredoSessao,
};
