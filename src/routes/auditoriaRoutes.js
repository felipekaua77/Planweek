const express = require('express');
const { exigirPermissao } = require('../middlewares/autenticacao');

/** Consulta aos logs de auditoria — exclusivo do Administrador (RF-CFG-02 / RNF-SEG-01). */
module.exports = function auditoriaRoutes(c) {
  const router = express.Router();
  router.use(exigirPermissao('auditoria:ler'));

  router.get('/', (req, res) => {
    res.json(
      c.services.auditoria.consultar({
        dataInicio: req.query.inicio || null,
        dataFim: req.query.fim || null,
        operacao: req.query.operacao || null,
        agendamentoId: req.query.agendamentoId ? Number(req.query.agendamentoId) : null,
        limite: req.query.limite,
      })
    );
  });

  return router;
};
