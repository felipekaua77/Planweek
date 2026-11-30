const crypto = require('crypto');
const Usuario = require('../domain/Usuario');
const { ErroAutenticacao, ErroPermissao } = require('../domain/erros');

const NOME_COOKIE_TOKEN = 'planweek.auth';

/** Assina um token de sessão stateless com HMAC-SHA256 para ambientes serverless multi-instância. */
function assinarTokenSessao(dados, segredo) {
  const payload = Buffer.from(JSON.stringify(dados), 'utf8').toString('base64url');
  const assinatura = crypto.createHmac('sha256', String(segredo)).update(payload).digest('base64url');
  return `${payload}.${assinatura}`;
}

/** Verifica a assinatura HMAC-SHA256 em tempo constante e decodifica o payload. */
function verificarTokenSessao(token, segredo) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, assinatura] = token.split('.');
  if (!payload || !assinatura) return null;
  const esperada = crypto.createHmac('sha256', String(segredo)).update(payload).digest('base64url');
  const bufA = Buffer.from(assinatura);
  const bufB = Buffer.from(esperada);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch (_) {
    return null;
  }
}

/** Extrai o valor de um cookie específico a partir do cabeçalho Cookie da requisição. */
function extrairCookie(req, nome) {
  const cabecalho = req && req.headers && req.headers.cookie;
  if (!cabecalho || typeof cabecalho !== 'string') return null;
  for (const parte of cabecalho.split(';')) {
    const idx = parte.indexOf('=');
    if (idx < 0) continue;
    if (parte.slice(0, idx).trim() === nome) {
      try {
        return decodeURIComponent(parte.slice(idx + 1).trim());
      } catch (_) {
        return parte.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

/**
 * Exige sessão válida (RF-AUT-01) e encerra sessões inativas (RF-AUT-02 / RNF-SEG-02).
 * A cada requisição o usuário é recarregado do banco: se foi inativado,
 * o acesso é bloqueado imediatamente (HU-02).
 * Em ambientes serverless (Netlify Functions), caso a requisição caia em outra instância Lambda,
 * recupera a sessão de forma segura via cookie assinado com HMAC-SHA256 (planweek.auth).
 */
function exigirAutenticacao({ usuarioRepo, obterTempoSessaoMin, segredoSessao = '', cookieSecure = false }) {
  return (req, res, next) => {
    const sessao = req.session;
    const agora = Date.now();
    const limiteMs = obterTempoSessaoMin() * 60 * 1000;

    let usuarioId = sessao && sessao.usuarioId;
    let ultimaAtividade = sessao && sessao.ultimaAtividade;

    if (!usuarioId && segredoSessao) {
      const tokenBruto = extrairCookie(req, NOME_COOKIE_TOKEN);
      const dadosToken = verificarTokenSessao(tokenBruto, segredoSessao);
      if (dadosToken && dadosToken.usuarioId) {
        usuarioId = dadosToken.usuarioId;
        ultimaAtividade = dadosToken.ultimaAtividade;
        if (sessao) {
          sessao.usuarioId = usuarioId;
          sessao.ultimaAtividade = ultimaAtividade;
        }
      }
    }

    if (!usuarioId) {
      return next(new ErroAutenticacao('Faça login para continuar.'));
    }

    if (ultimaAtividade && agora - ultimaAtividade > limiteMs) {
      res.clearCookie(NOME_COOKIE_TOKEN);
      res.clearCookie('planweek.sid');
      if (sessao && typeof sessao.destroy === 'function') {
        return sessao.destroy(() =>
          next(new ErroAutenticacao('Sessão encerrada por inatividade. Faça login novamente.'))
        );
      }
      return next(new ErroAutenticacao('Sessão encerrada por inatividade. Faça login novamente.'));
    }

    const usuario = usuarioRepo.buscarPorId(usuarioId);
    if (!usuario || !usuario.ativo) {
      res.clearCookie(NOME_COOKIE_TOKEN);
      res.clearCookie('planweek.sid');
      if (sessao && typeof sessao.destroy === 'function') {
        return sessao.destroy(() =>
          next(new ErroAutenticacao('Usuário inativo ou removido. Procure o administrador.'))
        );
      }
      return next(new ErroAutenticacao('Usuário inativo ou removido. Procure o administrador.'));
    }

    if (sessao) {
      sessao.ultimaAtividade = agora;
    }
    if (segredoSessao && (!ultimaAtividade || agora - ultimaAtividade > 30000)) {
      const novoToken = assinarTokenSessao({ usuarioId: usuario.id, ultimaAtividade: agora }, segredoSessao);
      res.cookie(NOME_COOKIE_TOKEN, novoToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: cookieSecure,
        path: '/',
      });
    }

    req.usuario = new Usuario(usuario);
    return next();
  };
}

/** Autorização por perfil — deny-by-default (RF-AUT-04 / RK-05). */
function exigirPermissao(acao) {
  return (req, res, next) => {
    if (req.usuario && req.usuario.temPermissao(acao)) return next();
    return next(new ErroPermissao());
  };
}

module.exports = {
  exigirAutenticacao,
  exigirPermissao,
  assinarTokenSessao,
  verificarTokenSessao,
  NOME_COOKIE_TOKEN,
};
