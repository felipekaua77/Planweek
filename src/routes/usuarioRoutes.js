const express = require('express');
const { exigirPermissao } = require('../middlewares/autenticacao');

/** Gestão de usuários e perfis — exclusivo do Administrador (RF-AUT-03). */
module.exports = function usuarioRoutes(c) {
  const router = express.Router();
  router.use(exigirPermissao('usuarios:gerenciar'));

  router.get('/', (req, res) => {
    res.json(c.services.usuarios.listar());
  });

  router.post('/', (req, res) => {
    res.status(201).json(c.services.usuarios.criar(req.body || {}, req.usuario));
  });

  router.put('/:id', (req, res) => {
    res.json(c.services.usuarios.atualizar(req.params.id, req.body || {}, req.usuario));
  });

  router.patch('/:id/ativo', (req, res) => {
    res.json(c.services.usuarios.alterarAtivo(req.params.id, Boolean(req.body && req.body.ativo), req.usuario));
  });

  return router;
};
