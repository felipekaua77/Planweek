const express = require('express');
const { exigirPermissao } = require('../middlewares/autenticacao');
const { PerfilAcesso } = require('../domain/enums');
const { inicioDaSemana, adicionarDias, dataLocalISO } = require('../domain/datas');

/**
 * Rotas de agendamentos, pré-validação de conflitos, recorrência semanal e relatórios
 * (RF-AGE-01 a 06, RF-VIS-01 a 04).
 */
module.exports = function agendamentoRoutes(c) {
  const router = express.Router();
  const svc = () => c.services.agendamentos;

  router.get('/', exigirPermissao('agenda:ler'), (req, res) => {
    const hoje = dataLocalISO(c.relogio());
    const dataRef = req.query.data || hoje;
    const inicio = req.query.inicio || inicioDaSemana(dataRef);
    const fim = req.query.fim || adicionarDias(inicio, 6);

    // RN-06: Usuário com perfil PROFISSIONAL visualiza prioritariamente sua própria agenda
    let profissionalId = req.query.profissionalId ? Number(req.query.profissionalId) : null;
    if (req.usuario.perfil === PerfilAcesso.PROFISSIONAL && req.usuario.profissionalId) {
      profissionalId = req.usuario.profissionalId;
    }

    const agendamentos = svc().listarPorPeriodo({
      dataInicio: inicio,
      dataFim: fim,
      profissionalId,
      pacienteId: req.query.pacienteId ? Number(req.query.pacienteId) : null,
      status: req.query.status || null,
    });

    const bloqueios = profissionalId
      ? c.services.profissionais.listarBloqueios(profissionalId, inicio, fim)
      : [];

    res.json({ inicio, fim, profissionalId, agendamentos, bloqueios });
  });

  router.post('/pre-validar', exigirPermissao('agendamentos:escrever'), (req, res) => {
    res.json(svc().preValidar(req.body || {}));
  });

  router.get('/relatorio', exigirPermissao('relatorios:ler'), (req, res) => {
    const hoje = dataLocalISO(c.relogio());
    const dataInicio = req.query.inicio || inicioDaSemana(hoje);
    const dataFim = req.query.fim || adicionarDias(dataInicio, 6);
    const profissionalId = req.query.profissionalId ? Number(req.query.profissionalId) : null;
    res.json(svc().gerarRelatorio({ dataInicio, dataFim, profissionalId }));
  });

  router.get('/:id', exigirPermissao('agenda:ler'), (req, res) => {
    res.json(svc().obter(req.params.id));
  });

  router.post('/', exigirPermissao('agendamentos:escrever'), (req, res) => {
    res.status(201).json(svc().agendar(req.body || {}, req.usuario));
  });

  router.put('/:id/remarcar', exigirPermissao('agendamentos:escrever'), (req, res) => {
    res.json(svc().remarcar(req.params.id, req.body || {}, req.usuario));
  });

  router.post('/:id/cancelar', exigirPermissao('agendamentos:escrever'), (req, res) => {
    res.json(svc().cancelar(req.params.id, req.body || {}, req.usuario));
  });

  router.patch('/:id/status', exigirPermissao('agendamentos:escrever'), (req, res) => {
    res.json(svc().alterarStatus(req.params.id, req.body || {}, req.usuario));
  });

  return router;
};
