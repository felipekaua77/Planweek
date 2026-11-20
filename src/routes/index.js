const express = require('express');
const usuarioRoutes = require('./usuarioRoutes');
const configuracaoRoutes = require('./configuracaoRoutes');

/**
 * Registro das rotas protegidas da API.
 * Todas exigem sessão válida; cada módulo aplica sua própria permissão.
 */
module.exports = function apiRoutes(c) {
  const router = express.Router();
  router.use('/usuarios', usuarioRoutes(c));
  router.use('/configuracao', configuracaoRoutes(c));
  return router;
};
