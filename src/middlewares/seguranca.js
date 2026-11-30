const { ErroMuitasTentativas, ErroPermissao } = require('../domain/erros');

const METODOS_LEITURA = new Set(['GET', 'HEAD', 'OPTIONS']);
const CONTENT_TYPES_FORM_CSRF = ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain'];

/**
 * Cabeçalhos básicos de segurança (RNF-SEG-02 / RNF-RES-03).
 * O frontend não usa scripts inline, permitindo CSP restritiva para scripts.
 */
function cabecalhosSeguranca(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'; base-uri 'self'"
  );
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

/**
 * Defesa em profundidade contra CSRF em rotas mutáveis da API (RNF-SEG-02).
 * 1. Recusa Content-Types de formulários HTML simples (que navegadores enviam sem preflight CORS).
 * 2. Quando Origin ou Referer estão presentes, exige que pertençam ao mesmo Host do servidor.
 */
function verificarOrigemCsrf(req, res, next) {
  if (METODOS_LEITURA.has(req.method)) return next();

  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (CONTENT_TYPES_FORM_CSRF.some((tipo) => contentType.startsWith(tipo))) {
    return next(new ErroPermissao('Formato de requisição não permitido para esta rota da API.'));
  }

  const origemHeader = req.headers.origin || req.headers.referer;
  if (!origemHeader) return next();

  const hostAlvo = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!hostAlvo) return next();

  try {
    const urlOrigem = new URL(origemHeader);
    if (urlOrigem.host.toLowerCase() !== hostAlvo) {
      return next(new ErroPermissao('Origem da requisição não autorizada (proteção CSRF).'));
    }
  } catch (_) {
    return next(new ErroPermissao('Cabeçalho de origem inválido.'));
  }

  return next();
}

/**
 * Limitador de tentativas de login contra ataques de força bruta (RNF-SEG-02).
 * Rastreia falhas por IP e por par IP+login em janela deslizante, com teto de memória.
 */
function criarLimitadorLogin({
  maxTentativas = 5,
  janelaMs = 15 * 60 * 1000,
  maxChaves = 2000,
  relogio = () => Date.now(),
} = {}) {
  const tentativas = new Map();

  function obterAgora() {
    const valor = relogio();
    return valor instanceof Date ? valor.getTime() : Number(valor);
  }

  function extrairChave(req) {
    const ip = req.ip || (req.socket && req.socket.remoteAddress) || 'desconhecido';
    const login = req.body && typeof req.body.login === 'string' ? req.body.login.trim().toLowerCase().slice(0, 60) : '';
    return `${ip}:${login}`;
  }

  function limparExpiradas(agora) {
    for (const [chave, reg] of tentativas.entries()) {
      if (agora - reg.inicioJanela >= janelaMs) {
        tentativas.delete(chave);
      }
    }
    if (tentativas.size > maxChaves) {
      const primeira = tentativas.keys().next().value;
      if (primeira !== undefined) tentativas.delete(primeira);
    }
  }

  function obterRegistroAtivo(chave, agora) {
    const reg = tentativas.get(chave);
    if (!reg) return null;
    if (agora - reg.inicioJanela >= janelaMs) {
      tentativas.delete(chave);
      return null;
    }
    return reg;
  }

  function verificar(req, res, next) {
    const agora = obterAgora();
    const chave = extrairChave(req);
    const reg = obterRegistroAtivo(chave, agora);
    if (reg && reg.falhas >= maxTentativas) {
      const segundosRestantes = Math.max(1, Math.ceil((reg.inicioJanela + janelaMs - agora) / 1000));
      res.setHeader('Retry-After', String(segundosRestantes));
      return next(
        new ErroMuitasTentativas(
          `Muitas tentativas de login. Aguarde ${segundosRestantes}s antes de tentar novamente.`,
          segundosRestantes
        )
      );
    }
    return next();
  }

  function registrarFalha(req) {
    const agora = obterAgora();
    limparExpiradas(agora);
    const chave = extrairChave(req);
    const reg = obterRegistroAtivo(chave, agora);
    if (reg) {
      reg.falhas += 1;
    } else {
      tentativas.set(chave, { falhas: 1, inicioJanela: agora });
    }
  }

  function limpar(req) {
    tentativas.delete(extrairChave(req));
  }

  return { verificar, registrarFalha, limpar };
}

module.exports = { cabecalhosSeguranca, verificarOrigemCsrf, criarLimitadorLogin };
