const express = require('express');
const { criarLimitadorLogin } = require('../middlewares/seguranca');

/** Rotas de autenticação (RF-AUT-01 / RF-AUT-02 / RNF-SEG-02). */
module.exports = function authRoutes(c, exigirLogin, opcoesLimitador = {}) {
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
      req.session.usuarioId = usuario.id;
      req.session.ultimaAtividade = Date.now();
      return res.json({ usuario: usuario.toJSON(), tempoSessaoMin: c.obterTempoSessaoMin() });
    });
  });

  router.post('/logout', (req, res) => {
    req.session.destroy(() => {
      res.clearCookie('planweek.sid');
      res.json({ mensagem: 'Sessão encerrada.' });
    });
  });

  router.get('/sessao', exigirLogin, (req, res) => {
    res.json({ usuario: req.usuario.toJSON(), tempoSessaoMin: c.obterTempoSessaoMin() });
  });

  return router;
};
