const { Agendamento } = require('../src/domain/Agendamento');
const ConfiguracaoClinica = require('../src/domain/ConfiguracaoClinica');
const Profissional = require('../src/domain/Profissional');
const Paciente = require('../src/domain/Paciente');
const AgendamentoService = require('../src/services/AgendamentoService');
const { StatusAgendamento, EscopoAlteracao, OperacaoAuditoria } = require('../src/domain/enums');

/**
 * Cria dublês (stubs e mocks) para testar o AgendamentoService isoladamente,
 * sem tocar em banco SQLite ou rede real.
 */
function criarDubles({ agendamentosPorData = {}, bloqueios = [], config = null } = {}) {
  const configuracaoPadrao =
    config ||
    new ConfiguracaoClinica({
      nomeClinica: 'Clínica Planweek',
      diasFuncionamento: [1, 2, 3, 4, 5, 6],
      horaAbertura: '08:00',
      horaFechamento: '18:00',
      duracaoPadraoMin: 30,
    });

  const agendamentoRepo = {
    // Stub: devolve a lista simulada de agendamentos daquela data
    listarPorData: jest.fn(({ data }) => agendamentosPorData[data] || []),
    buscarPorId: jest.fn(),
    listarPorPeriodo: jest.fn(() => []),
    listarPorSerieAPartirDe: jest.fn(() => []),
    // Híbrido (Stub + Mock): devolve o objeto com id atribuído e permite verificar chamadas
    salvar: jest.fn((ag) => new Agendamento({ ...ag, id: ag.id || 101 })),
    salvarSerieComOcorrencias: jest.fn((serie, ocorrencias) => ({
      serie: { ...serie, id: 50 },
      agendamentos: ocorrencias.map((o, idx) => new Agendamento({ ...o, id: 200 + idx, serieId: 50 })),
    })),
    atualizarAtivaSerie: jest.fn(),
  };

  const pacienteRepo = {
    buscarPorId: jest.fn((id) => new Paciente({ id, nomeCompleto: 'Lucas Mendes', telefone: '88999990000', ativo: true })),
  };

  const profissionalRepo = {
    buscarPorId: jest.fn(
      (id) =>
        new Profissional({
          id,
          nome: 'Dra. Helena Costa',
          especialidade: 'Psicologia',
          ativo: true,
          disponibilidades: [1, 2, 3, 4, 5, 6].map((d) => ({
            diaSemana: d,
            horaInicio: '08:00',
            horaFim: '18:00',
          })),
        })
    ),
  };

  const bloqueioRepo = {
    listarPorProfissionalEPeriodo: jest.fn(() => bloqueios),
  };

  const configuracaoService = {
    obter: jest.fn(() => configuracaoPadrao),
  };

  // Mock: registra o efeito colateral obrigatório de auditoria (RF-CFG-02 / RNF-SEG-01)
  const auditoria = {
    registrar: jest.fn(),
  };

  // Mock opcional de notificação
  const notificador = {
    enviarConfirmacao: jest.fn(),
    enviarCancelamento: jest.fn(),
  };

  const service = new AgendamentoService({
    agendamentoRepo,
    pacienteRepo,
    profissionalRepo,
    bloqueioRepo,
    configuracaoService,
    auditoria,
    notificador,
    relogio: () => new Date('2026-11-15T10:00:00'),
  });

  return {
    service,
    agendamentoRepo,
    pacienteRepo,
    profissionalRepo,
    bloqueioRepo,
    configuracaoService,
    auditoria,
    notificador,
  };
}

describe('Classe 2 do Planweek: AgendamentoService (RF-AGE-01 a 05, RF-CFG-01/02, RN-01 a 04)', () => {
  describe('Agendamento avulso e limites do expediente (RF-AGE-01 / RN-02 / RN-03)', () => {
    test('salva agendamento avulso no limite exato da abertura (08:00) e registra log de auditoria', () => {
      const { service, agendamentoRepo, auditoria, notificador } = criarDubles();

      const res = service.agendar(
        { pacienteId: 1, profissionalId: 2, data: '2026-11-18', horaInicio: '08:00' },
        { id: 1 }
      );

      expect(res.agendamento.horaInicio).toBe('08:00');
      expect(res.agendamento.horaFim).toBe('08:30');
      expect(agendamentoRepo.salvar).toHaveBeenCalledTimes(1);
      expect(auditoria.registrar).toHaveBeenCalledWith(
        { id: 1 },
        OperacaoAuditoria.CRIACAO,
        expect.objectContaining({ agendamentoId: 101 })
      );
      expect(notificador.enviarConfirmacao).toHaveBeenCalledTimes(1);
    });

    test('aceita agendamento no último bloco válido do expediente (17:30 com 30 min, terminando às 18:00)', () => {
      const { service, agendamentoRepo } = criarDubles();

      const res = service.agendar({
        pacienteId: 1,
        profissionalId: 2,
        data: '2026-11-18',
        horaInicio: '17:30',
      });

      expect(res.agendamento.horaFim).toBe('18:00');
      expect(agendamentoRepo.salvar).toHaveBeenCalledTimes(1);
    });

    test('recusa agendamento 1 minuto antes da abertura (07:59) e não grava nem registra auditoria', () => {
      const { service, agendamentoRepo, auditoria } = criarDubles();

      expect(() =>
        service.agendar({ pacienteId: 1, profissionalId: 2, data: '2026-11-18', horaInicio: '07:59' })
      ).toThrow('Fora do horário de funcionamento');

      expect(agendamentoRepo.salvar).not.toHaveBeenCalled();
      expect(auditoria.registrar).not.toHaveBeenCalled();
    });

    test('recusa agendamento que ultrapassa o fechamento em 1 minuto (iniciando às 17:31 e terminando às 18:01)', () => {
      const { service, agendamentoRepo } = criarDubles();

      expect(() =>
        service.agendar({ pacienteId: 1, profissionalId: 2, data: '2026-11-18', horaInicio: '17:31' })
      ).toThrow('Fora do horário de funcionamento');

      expect(agendamentoRepo.salvar).not.toHaveBeenCalled();
    });

    test('recusa agendamento quando o horário já está ocupado para o profissional e não salva duplicidade', () => {
      const ocupado = new Agendamento({
        id: 77,
        pacienteId: 9,
        profissionalId: 2,
        data: '2026-11-18',
        horaInicio: '09:00',
        duracaoMin: 30,
        status: StatusAgendamento.CONFIRMADO,
        pacienteNome: 'Carlos Eduardo',
      });
      const { service, agendamentoRepo, auditoria } = criarDubles({
        agendamentosPorData: { '2026-11-18': [ocupado] },
      });

      expect(() =>
        service.agendar({ pacienteId: 1, profissionalId: 2, data: '2026-11-18', horaInicio: '09:00' })
      ).toThrow('Horário já ocupado para este profissional');

      expect(agendamentoRepo.salvar).not.toHaveBeenCalled();
      expect(auditoria.registrar).not.toHaveBeenCalled();
    });
  });

  describe('Agendamento com recorrência semanal (RF-AGE-02 / RN-04)', () => {
    test('cria série recorrente de 4 semanas quando todas as datas futuras estão livres', () => {
      const { service, agendamentoRepo, auditoria } = criarDubles();

      const res = service.agendar(
        {
          pacienteId: 1,
          profissionalId: 2,
          data: '2026-11-18',
          horaInicio: '09:00',
          recorrente: true,
          quantidadeSemanas: 4,
        },
        { id: 1 }
      );

      expect(res.tipo).toBe('RECORRENTE_SEMANAL');
      expect(res.agendamentos).toHaveLength(4);
      expect(agendamentoRepo.salvarSerieComOcorrencias).toHaveBeenCalledTimes(1);
      expect(auditoria.registrar).toHaveBeenCalledWith(
        { id: 1 },
        OperacaoAuditoria.CRIACAO,
        expect.objectContaining({
          detalhes: expect.objectContaining({ tipo: 'RECORRENTE_SEMANAL', quantidadeSemanas: 4 }),
        })
      );
    });

    test('aborta a gravação de toda a série quando há conflito na 3ª semana (02/12/2026) — RN-04', () => {
      const conflitoSemana3 = new Agendamento({
        id: 88,
        pacienteId: 5,
        profissionalId: 2,
        data: '2026-12-02',
        horaInicio: '09:00',
        duracaoMin: 30,
        status: StatusAgendamento.CONFIRMADO,
      });
      const { service, agendamentoRepo, auditoria } = criarDubles({
        agendamentosPorData: { '2026-12-02': [conflitoSemana3] },
      });

      expect(() =>
        service.agendar({
          pacienteId: 1,
          profissionalId: 2,
          data: '2026-11-18',
          horaInicio: '09:00',
          recorrente: true,
          quantidadeSemanas: 4,
        })
      ).toThrow('02/12/2026');

      expect(agendamentoRepo.salvarSerieComOcorrencias).not.toHaveBeenCalled();
      expect(auditoria.registrar).not.toHaveBeenCalled();
    });
  });

  describe('Cancelamento e remarcação no serviço (RF-AGE-04 / RF-AGE-05)', () => {
    test('cancela atendimento existente, persiste status CANCELADO e registra auditoria', () => {
      const { service, agendamentoRepo, auditoria, notificador } = criarDubles();
      const existente = new Agendamento({
        id: 55,
        pacienteId: 1,
        profissionalId: 2,
        data: '2026-11-18',
        horaInicio: '09:00',
        status: StatusAgendamento.CONFIRMADO,
      });
      agendamentoRepo.buscarPorId.mockReturnValue(existente);

      const res = service.cancelar(55, { motivo: 'Paciente com febre', escopo: EscopoAlteracao.APENAS_ESTE }, { id: 2 });

      expect(res.agendamento.status).toBe(StatusAgendamento.CANCELADO);
      expect(agendamentoRepo.salvar).toHaveBeenCalledTimes(1);
      expect(auditoria.registrar).toHaveBeenCalledWith(
        { id: 2 },
        OperacaoAuditoria.CANCELAMENTO,
        expect.objectContaining({ agendamentoId: 55 })
      );
      expect(notificador.enviarCancelamento).toHaveBeenCalledTimes(1);
    });

    test('lança ErroNaoEncontrado ao tentar cancelar um agendamento inexistente', () => {
      const { service, agendamentoRepo } = criarDubles();
      agendamentoRepo.buscarPorId.mockReturnValue(null);

      expect(() => service.cancelar(999, { motivo: 'Teste' })).toThrow('Agendamento não encontrado');
      expect(agendamentoRepo.salvar).not.toHaveBeenCalled();
    });
  });
});
