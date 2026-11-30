const express = require('express');
const { exigirPermissao } = require('../middlewares/autenticacao');
const { ErroValidacao } = require('../domain/erros');
const { dataValida } = require('../domain/datas');

/** Profissionais, grade semanal e bloqueios (RF-PRO-01 a RF-PRO-03). */
module.exports = function profissionalRoutes(c) {
  const router = express.Router();
  const svc = () => c.services.profissionais;

  router.get('/', exigirPermissao('profissionais:ler'), (req, res) => {
    res.json(svc().listar({ incluirInativos: req.query.inativos === 'true' }));
  });

  router.get('/:id', exigirPermissao('profissionais:ler'), (req, res) => {
    res.json(svc().obter(req.params.id));
  });

  router.post('/', exigirPermissao('profissionais:escrever'), (req, res) => {
    res.status(201).json(svc().criar(req.body || {}));
  });

  router.put('/:id', exigirPermissao('profissionais:escrever'), (req, res) => {
    res.json(svc().atualizar(req.params.id, req.body || {}));
  });

  router.put('/:id/grade', exigirPermissao('profissionais:escrever'), (req, res) => {
    res.json(svc().definirGrade(req.params.id, (req.body && req.body.disponibilidades) || []));
  });

  router.patch('/:id/ativo', exigirPermissao('profissionais:escrever'), (req, res) => {
    res.json(svc().alterarAtivo(req.params.id, Boolean(req.body && req.body.ativo)));
  });

  router.get('/:id/bloqueios', exigirPermissao('profissionais:ler'), (req, res) => {
    const { inicio, fim } = req.query;
    if (!dataValida(inicio) || !dataValida(fim)) throw new ErroValidacao('Informe o período (inicio e fim) no formato AAAA-MM-DD.');
    res.json(svc().listarBloqueios(req.params.id, inicio, fim));
  });

  // Bloqueios podem ser lançados pela Recepção (avisos de ausência) e pelo Administrador.
  router.post('/:id/bloqueios', exigirPermissao('agendamentos:escrever'), (req, res) => {
    res.status(201).json(svc().bloquear(Number(req.params.id), req.body || {}));
  });

  router.delete('/:id/bloqueios/:bloqueioId', exigirPermissao('agendamentos:escrever'), (req, res) => {
    svc().removerBloqueio(req.params.bloqueioId, req.params.id);
    res.status(204).end();
  });

  return router;
};
