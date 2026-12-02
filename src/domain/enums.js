/** Enumerações do diagrama de classes (Unidade 3). */

const PerfilAcesso = Object.freeze({
  ADMINISTRADOR: 'ADMINISTRADOR',
  RECEPCAO: 'RECEPCAO',
  PROFISSIONAL: 'PROFISSIONAL',
});

const StatusAgendamento = Object.freeze({
  AGENDADO: 'AGENDADO',
  CONFIRMADO: 'CONFIRMADO',
  REALIZADO: 'REALIZADO',
  FALTA_PACIENTE: 'FALTA_PACIENTE',
  CANCELADO: 'CANCELADO',
});

/** Status que ocupam o horário na grade (RN-01). */
const STATUS_ATIVOS = Object.freeze([StatusAgendamento.AGENDADO, StatusAgendamento.CONFIRMADO]);

/** Escopo de remarcação/cancelamento de séries (RF-AGE-04 / RF-AGE-05). */
const EscopoAlteracao = Object.freeze({
  APENAS_ESTE: 'APENAS_ESTE',
  ESTE_E_PROXIMOS: 'ESTE_E_PROXIMOS',
});

/** Operações registradas no log de auditoria (RF-CFG-02). */
const OperacaoAuditoria = Object.freeze({
  CRIACAO: 'CRIACAO',
  REMARCACAO: 'REMARCACAO',
  CANCELAMENTO: 'CANCELAMENTO',
  ALTERACAO_STATUS: 'ALTERACAO_STATUS',
  CONFIGURACAO: 'CONFIGURACAO',
  USUARIO: 'USUARIO',
  LGPD: 'LGPD',
});

/**
 * Matriz de permissões por perfil (RF-AUT-04 / RN-06 / RNF-SEG-01 / LGPD).
 * Política deny-by-default: o que não está listado é proibido (RK-05).
 * - pacientes:clinico: sigilo de observações clínicas (saúde) — bloqueado para Recepção.
 * - pacientes:anonimizar: anonimização LGPD (Art. 18) — exclusivo do Administrador.
 */
const PERMISSOES = Object.freeze({
  [PerfilAcesso.ADMINISTRADOR]: [
    'agenda:ler', 'agendamentos:escrever',
    'pacientes:ler', 'pacientes:escrever', 'pacientes:clinico', 'pacientes:anonimizar',
    'profissionais:ler', 'profissionais:escrever',
    'config:ler', 'config:escrever',
    'usuarios:gerenciar', 'auditoria:ler', 'relatorios:ler',
  ],
  [PerfilAcesso.RECEPCAO]: [
    'agenda:ler', 'agendamentos:escrever',
    'pacientes:ler', 'pacientes:escrever',
    'profissionais:ler', 'config:ler', 'relatorios:ler',
  ],
  [PerfilAcesso.PROFISSIONAL]: [
    'agenda:ler', 'pacientes:ler', 'pacientes:clinico', 'profissionais:ler', 'config:ler',
  ],
});

module.exports = {
  PerfilAcesso,
  StatusAgendamento,
  STATUS_ATIVOS,
  EscopoAlteracao,
  OperacaoAuditoria,
  PERMISSOES,
};
