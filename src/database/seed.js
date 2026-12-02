const env = require('../config/env');
const { abrirBanco } = require('./conexao');
const { inicializarDados, SENHA_ADMIN_INICIAL, SENHA_RECEPCAO_INICIAL } = require('./inicializacao');
const { criarContainer } = require('../container');
const { PerfilAcesso, StatusAgendamento } = require('../domain/enums');
const { inicioDaSemana, adicionarDias, dataLocalISO } = require('../domain/datas');

/**
 * Popula o banco SQLite do Planweek com dados realistas de demonstração
 * correspondentes ao Protótipo da Unidade 3 (RNF-CON-04 / RK-07).
 */
function executarSeed(db = abrirBanco(env.caminhoBanco), { silencioso = false, resetar = false } = {}) {
  if (resetar) {
    db.exec(`
      DELETE FROM sessao_http;
      DELETE FROM log_auditoria;
      DELETE FROM agendamento;
      DELETE FROM serie_recorrencia;
      DELETE FROM bloqueio_agenda;
      DELETE FROM disponibilidade_semanal;
      DELETE FROM usuario;
      DELETE FROM profissional;
      DELETE FROM paciente;
      DELETE FROM configuracao_clinica;
      DELETE FROM sqlite_sequence;
    `);
    if (!silencioso) console.log('[Planweek Seed] Dados anteriores removidos (--reset).');
  }

  const c = criarContainer(db);
  inicializarDados(c, { log: silencioso ? () => {} : console.log });

  if (c.repos.profissional.listar({ incluirInativos: true }).length > 0) {
    if (!silencioso) console.log('[Planweek Seed] Dados já existentes. Use "npm run seed:reset" para recriar na semana atual.');
    return c;
  }

  const admin = c.repos.usuario.buscarPorLogin('admin');

  // 1. Profissionais e Grades Semanais (RF-PRO-01 / RF-PRO-02)
  const draHelena = c.services.profissionais.criar({
    nome: 'Dra. Helena Costa',
    especialidade: 'Psicologia Clínica',
    registroConselho: 'CRP 11/14582',
    telefone: '88999112233',
    corAgenda: '#2563EB',
    disponibilidades: [1, 2, 3, 4, 5].map((diaSemana) => ({
      diaSemana,
      horaInicio: '08:00',
      horaFim: '18:00',
    })),
  });

  const drRafael = c.services.profissionais.criar({
    nome: 'Dr. Rafael Nogueira',
    especialidade: 'Fisioterapia',
    registroConselho: 'CREFITO 218940-F',
    telefone: '88999445566',
    corAgenda: '#16A34A',
    disponibilidades: [1, 2, 3, 4, 5, 6].map((diaSemana) => ({
      diaSemana,
      horaInicio: '08:00',
      horaFim: diaSemana === 6 ? '12:00' : '18:00',
    })),
  });

  // 2. Contas da Equipe e Perfis (RF-AUT-03 / RF-AUT-04): apenas Administrador e Recepção
  c.services.usuarios.criar(
    { nome: 'Recepção', login: 'recepcao', senha: SENHA_RECEPCAO_INICIAL, perfil: PerfilAcesso.RECEPCAO },
    admin
  );

  // 3. Pacientes (RF-PAC-01 + LGPD)
  const pCarlos = c.services.pacientes.criar({
    nomeCompleto: 'Carlos Eduardo Lima',
    telefone: '88996110011',
    email: 'carlos.lima@exemplo.com',
    observacoes: 'Prefere atendimento no primeiro horário da manhã.',
    observacoesClinicas: 'Acompanhamento semanal fictício — evolução estável (sigilo LGPD).',
    consentimentoLgpd: true,
  });
  const pAna = c.services.pacientes.criar({
    nomeCompleto: 'Ana Beatriz Rocha',
    telefone: '88996220022',
    email: 'ana.rocha@exemplo.com',
    observacoes: 'Confirmar presença por mensagem no dia anterior.',
    consentimentoLgpd: true,
  });
  const pLucas = c.services.pacientes.criar({
    nomeCompleto: 'Lucas Mendes Silva',
    telefone: '88996330033',
    email: 'lucas.mendes@exemplo.com',
    consentimentoLgpd: true,
  });
  const pFernanda = c.services.pacientes.criar({
    nomeCompleto: 'Fernanda Souza',
    telefone: '88996440044',
    consentimentoLgpd: false,
  });
  const pRoberto = c.services.pacientes.criar({
    nomeCompleto: 'Roberto Almeida',
    telefone: '88996550055',
    consentimentoLgpd: true,
  });

  // 4. Agendamentos Avulsos, Recorrentes Semanais e Bloqueio na semana atual
  const seg = inicioDaSemana(dataLocalISO(c.relogio()));
  const ter = adicionarDias(seg, 1);
  const qua = adicionarDias(seg, 2);
  const qui = adicionarDias(seg, 3);

  c.services.agendamentos.agendar(
    {
      pacienteId: pCarlos.id,
      profissionalId: draHelena.id,
      data: seg,
      horaInicio: '08:00',
      status: StatusAgendamento.CONFIRMADO,
      recorrente: true,
      quantidadeSemanas: 6,
    },
    admin
  );

  c.services.agendamentos.agendar(
    {
      pacienteId: pAna.id,
      profissionalId: draHelena.id,
      data: ter,
      horaInicio: '08:30',
      status: StatusAgendamento.CONFIRMADO,
      recorrente: true,
      quantidadeSemanas: 8,
    },
    admin
  );

  c.services.agendamentos.agendar(
    {
      pacienteId: pLucas.id,
      profissionalId: draHelena.id,
      data: qua,
      horaInicio: '09:00',
      status: StatusAgendamento.CONFIRMADO,
      recorrente: true,
      quantidadeSemanas: 8,
    },
    admin
  );

  c.services.agendamentos.agendar(
    {
      pacienteId: pFernanda.id,
      profissionalId: draHelena.id,
      data: seg,
      horaInicio: '08:30',
      status: StatusAgendamento.AGENDADO,
      recorrente: false,
    },
    admin
  );

  c.services.agendamentos.agendar(
    {
      pacienteId: pRoberto.id,
      profissionalId: drRafael.id,
      data: qua,
      horaInicio: '10:30',
      status: StatusAgendamento.CONFIRMADO,
      recorrente: true,
      quantidadeSemanas: 4,
    },
    admin
  );

  // Bloqueio de agenda (RF-PRO-03)
  c.services.profissionais.bloquear(draHelena.id, {
    data: qui,
    horaInicio: '10:00',
    horaFim: '10:30',
    motivo: 'Reunião Clínica Semanal',
  });

  if (!silencioso) {
    console.log(
      `[Planweek Seed] Base populada com sucesso! Logins: admin / ${SENHA_ADMIN_INICIAL} | recepcao / ${SENHA_RECEPCAO_INICIAL}`
    );
  }
  return c;
}

if (require.main === module) {
  const resetar = process.argv.includes('--reset');
  executarSeed(undefined, { resetar });
}

module.exports = { executarSeed };
