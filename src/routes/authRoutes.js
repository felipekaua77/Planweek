const express = require('express');
const { criarLimitadorLogin } = require('../middlewares/seguranca');
const { assinarTokenSessao, NOME_COOKIE_TOKEN } = require('../middlewares/autenticacao');

/** Rotas de autenticação (RF-AUT-01 / RF-AUT-02 / RNF-SEG-02). */
module.exports = function authRoutes(
  c,
  exigirLogin,
  opcoesLimitador = {},
  { segredoSessao = '', cookieSecure = false } = {}
) {
  const router = express.Router();
  const limitador = criarLimitadorLogin({ relogio: c.relogio, ...opcoesLimitador });

  router.post('/login', limitador.verificar, (req, res, next) => {
    const { login, senha } = req.body || {};
    let usuario;
    try {
      usuario = c.services.auth.autenticar(login, senha);
    } catch (erro) {
      limitador.registrarFalha(req);
      return next(erro);
    }

    limitador.limpar(req);
    // Nova sessão a cada login (evita fixação de sessão).
    return req.session.regenerate((erro) => {
      if (erro) return next(erro);
      const agora = Date.now();
      req.session.usuarioId = usuario.id;
      req.session.ultimaAtividade = agora;
      if (segredoSessao) {
        const token = assinarTokenSessao({ usuarioId: usuario.id, ultimaAtividade: agora }, segredoSessao);
        res.cookie(NOME_COOKIE_TOKEN, token, {
          httpOnly: true,
          sameSite: 'lax',
          secure: cookieSecure,
          path: '/',
        });
      }
      return res.json({ usuario: usuario.toJSON(), tempoSessaoMin: c.obterTempoSessaoMin() });
    });
  });

  router.post('/logout', (req, res) => {
    req.session.destroy(() => {
      res.clearCookie('planweek.sid');
      res.clearCookie(NOME_COOKIE_TOKEN);
      res.json({ mensagem: 'Sessão encerrada.' });
    });
  });

  router.get('/sessao', exigirLogin, (req, res) => {
    res.json({ usuario: req.usuario.toJSON(), tempoSessaoMin: c.obterTempoSessaoMin() });
  });

  router.post('/alterar-senha', exigirLogin, (req, res) => {
    const { senhaAtual, novaSenha } = req.body || {};
    const atualizado = c.services.auth.alterarPropriaSenha(req.usuario.id, { senhaAtual, novaSenha });
    res.json({ mensagem: 'Senha alterada com sucesso.', usuario: atualizado.toJSON() });
  });

  return router;
};
