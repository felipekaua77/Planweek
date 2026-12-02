const express = require('express');
const { exigirPermissao } = require('../middlewares/autenticacao');

/**
 * Pacientes: leitura para todos os perfis; escrita para Administrador e Recepção.
 * Observações clínicas sigilosas (LGPD) são ocultadas da Recepção e editáveis apenas
 * por Profissional ou Administrador; anonimização é exclusiva do Administrador.
 */
module.exports = function pacienteRoutes(c) {
  const router = express.Router();

  router.get('/', exigirPermissao('pacientes:ler'), (req, res) => {
    const lista = c.services.pacientes.pesquisar({
      termo: req.query.termo || '',
      incluirInativos: req.query.inativos === 'true',
      limite: req.query.limite,
    });
    res.json(lista.map((p) => p.paraUsuario(req.usuario)));
  });

  router.get('/:id/exportar-lgpd', exigirPermissao('pacientes:ler'), (req, res) => {
    res.json(c.services.pacientes.exportarDadosTitular(req.params.id, req.usuario));
  });

  router.get('/:id', exigirPermissao('pacientes:ler'), (req, res) => {
    res.json(c.services.pacientes.obter(req.params.id).paraUsuario(req.usuario));
  });

  router.post('/', exigirPermissao('pacientes:escrever'), (req, res) => {
    res.status(201).json(c.services.pacientes.criar(req.body || {}, req.usuario).paraUsuario(req.usuario));
  });

  router.put('/:id', exigirPermissao('pacientes:escrever'), (req, res) => {
    res.json(c.services.pacientes.atualizar(req.params.id, req.body || {}, req.usuario).paraUsuario(req.usuario));
  });

  router.patch('/:id/observacoes-clinicas', exigirPermissao('pacientes:clinico'), (req, res) => {
    const salvo = c.services.pacientes.atualizarObservacoesClinicas(
      req.params.id,
      req.body && req.body.observacoesClinicas,
      req.usuario
    );
    res.json(salvo.paraUsuario(req.usuario));
  });

  router.patch('/:id/ativo', exigirPermissao('pacientes:escrever'), (req, res) => {
    res.json(c.services.pacientes.alterarAtivo(req.params.id, Boolean(req.body && req.body.ativo)).paraUsuario(req.usuario));
  });

  router.post('/:id/anonimizar', exigirPermissao('pacientes:anonimizar'), (req, res) => {
    const salvo = c.services.pacientes.anonimizar(req.params.id, req.body || {}, req.usuario);
    res.json(salvo.paraUsuario(req.usuario));
  });

  return router;
};
