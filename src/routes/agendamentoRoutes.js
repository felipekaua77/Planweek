const express = require('express');
const { exigirPermissao } = require('../middlewares/autenticacao');
const { PerfilAcesso } = require('../domain/enums');
const { ErroValidacao, ErroPermissao } = require('../domain/erros');
const { exigirData, inicioDaSemana, adicionarDias, diferencaDias, dataLocalISO } = require('../domain/datas');

const MAX_DIAS_CONSULTA = 366;

function validarPeriodoConsulta(inicio, fim) {
  exigirData(inicio, 'data inicial');
  exigirData(fim, 'data final');
  const dias = diferencaDias(inicio, fim);
  if (dias < 0) {
    throw new ErroValidacao('A data inicial não pode ser posterior à data final.');
  }
  if (dias > MAX_DIAS_CONSULTA) {
    throw new ErroValidacao(`O período consultado não pode ultrapassar ${MAX_DIAS_CONSULTA} dias.`);
  }
}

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
    if (req.query.data) exigirData(dataRef, 'data de referência');
    const inicio = req.query.inicio || inicioDaSemana(dataRef);
    const fim = req.query.fim || adicionarDias(inicio, 6);
    validarPeriodoConsulta(inicio, fim);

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
    validarPeriodoConsulta(dataInicio, dataFim);
    let profissionalId = req.query.profissionalId ? Number(req.query.profissionalId) : null;
    if (req.usuario.perfil === PerfilAcesso.PROFISSIONAL && req.usuario.profissionalId) {
      profissionalId = req.usuario.profissionalId;
    }
    res.json(svc().gerarRelatorio({ dataInicio, dataFim, profissionalId }));
  });

  router.get('/:id', exigirPermissao('agenda:ler'), (req, res) => {
    const agendamento = svc().obter(req.params.id);
    if (
      req.usuario.perfil === PerfilAcesso.PROFISSIONAL &&
      req.usuario.profissionalId &&
      agendamento.profissionalId !== req.usuario.profissionalId
    ) {
      throw new ErroPermissao('Você só pode visualizar agendamentos da sua própria agenda.');
    }
    res.json(agendamento);
  });

  router.post('/', exigirPermissao('agendamentos:escrever'), (req, res) => {
    res.status(201).json(svc().agendar(req.body || {}, req.usuario));
  });

  router.put('/:id/remarcar', exigirPermissao('agendamentos:escrever'), (req, res) => {
    res.json(svc().remarcar(req.params.id, req.body || {}, req.usuario));
  });

  router.post('/:id/cancelar', exigirPermissao('agendamentos:escrever'), (req, res) => {
    const { motivo, escopo, exigirAntecedencia24h } = req.body || {};
    res.json(
      svc().cancelar(
        req.params.id,
        { motivo, escopo, exigirAntecedencia24h: Boolean(exigirAntecedencia24h) },
        req.usuario
      )
    );
  });

  router.patch('/:id/status', exigirPermissao('agendamentos:escrever'), (req, res) => {
    res.json(svc().alterarStatus(req.params.id, req.body || {}, req.usuario));
  });

  return router;
};
