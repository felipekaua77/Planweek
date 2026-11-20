const express = require('express');
const { exigirPermissao } = require('../middlewares/autenticacao');

/** Configurações da clínica: leitura para todos, edição só para Administrador (HU-01). */
module.exports = function configuracaoRoutes(c) {
  const router = express.Router();

  router.get('/', exigirPermissao('config:ler'), (req, res) => {
    const config = c.services.configuracao.obter();
    res.json({ ...config, slots: config.gerarSlots() });
  });

  router.put('/', exigirPermissao('config:escrever'), (req, res) => {
    const config = c.services.configuracao.atualizar(req.body || {}, req.usuario);
    res.json({ ...config, slots: config.gerarSlots() });
  });

  return router;
};
