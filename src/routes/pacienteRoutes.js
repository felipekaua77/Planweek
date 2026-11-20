const express = require('express');
const { exigirPermissao } = require('../middlewares/autenticacao');

/** Pacientes: leitura para todos os perfis; escrita para Administrador e Recepção. */
module.exports = function pacienteRoutes(c) {
  const router = express.Router();

  router.get('/', exigirPermissao('pacientes:ler'), (req, res) => {
    res.json(
      c.services.pacientes.pesquisar({
        termo: req.query.termo || '',
        incluirInativos: req.query.inativos === 'true',
        limite: req.query.limite,
      })
    );
  });

  router.get('/:id', exigirPermissao('pacientes:ler'), (req, res) => {
    res.json(c.services.pacientes.obter(req.params.id));
  });

  router.post('/', exigirPermissao('pacientes:escrever'), (req, res) => {
    res.status(201).json(c.services.pacientes.criar(req.body || {}));
  });

  router.put('/:id', exigirPermissao('pacientes:escrever'), (req, res) => {
    res.json(c.services.pacientes.atualizar(req.params.id, req.body || {}));
  });

  router.patch('/:id/ativo', exigirPermissao('pacientes:escrever'), (req, res) => {
    res.json(c.services.pacientes.alterarAtivo(req.params.id, Boolean(req.body && req.body.ativo)));
  });

  return router;
};
