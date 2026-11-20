const express = require('express');
const usuarioRoutes = require('./usuarioRoutes');
const configuracaoRoutes = require('./configuracaoRoutes');
const pacienteRoutes = require('./pacienteRoutes');
const profissionalRoutes = require('./profissionalRoutes');
const agendamentoRoutes = require('./agendamentoRoutes');
const auditoriaRoutes = require('./auditoriaRoutes');

/**
 * Registro das rotas protegidas da API.
 * Todas exigem sessão válida; cada módulo aplica sua própria permissão.
 */
module.exports = function apiRoutes(c) {
  const router = express.Router();
  router.use('/usuarios', usuarioRoutes(c));
  router.use('/configuracao', configuracaoRoutes(c));
  router.use('/pacientes', pacienteRoutes(c));
  router.use('/profissionais', profissionalRoutes(c));
  router.use('/agendamentos', agendamentoRoutes(c));
  router.use('/auditoria', auditoriaRoutes(c));
  return router;
};
