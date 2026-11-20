const express = require('express');

/** Rotas de autenticação (RF-AUT-01 / RF-AUT-02). */
module.exports = function authRoutes(c, exigirLogin) {
  const router = express.Router();

  router.post('/login', (req, res, next) => {
    const { login, senha } = req.body || {};
    const usuario = c.services.auth.autenticar(login, senha);
    // Nova sessão a cada login (evita fixação de sessão).
    req.session.regenerate((erro) => {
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
