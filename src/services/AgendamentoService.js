const { Agendamento } = require('../domain/Agendamento');
const { SerieRecorrencia } = require('../domain/SerieRecorrencia');
const { StatusAgendamento, EscopoAlteracao, OperacaoAuditoria } = require('../domain/enums');
const { ErroValidacao, ErroNaoEncontrado, ErroConflito } = require('../domain/erros');
const {
  exigirData,
  exigirHora,
  somarMinutos,
  formatarDataBR,
  adicionarDias,
  diferencaDias,
  dataHoraLocalISO,
} = require('../domain/datas');

/**
 * Serviço de domínio para Agendamentos Avulsos, Recorrência Semanal, Validação de Conflitos,
 * Remarcação, Cancelamento e Relatórios Operacionais (RF-AGE-01 a 06, RF-VIS-01 a 04).
 */
class AgendamentoService {
  constructor({
    agendamentoRepo,
    pacienteRepo,
    profissionalRepo,
    bloqueioRepo,
    configuracaoService,
    auditoria,
    notificador = null,
    relogio = () => new Date(),
  }) {
    this.agendamentoRepo = agendamentoRepo;
    this.pacienteRepo = pacienteRepo;
    this.profissionalRepo = profissionalRepo;
    this.bloqueioRepo = bloqueioRepo;
    this.configuracaoService = configuracaoService;
    this.auditoria = auditoria;
    this.notificador = notificador;
    this.relogio = relogio;
  }

  obter(id) {
    const ag = this.agendamentoRepo.buscarPorId(Number(id));
    if (!ag) throw new ErroNaoEncontrado('Agendamento');
    return ag;
  }

  listarPorPeriodo(filtros) {
    return this.agendamentoRepo.listarPorPeriodo(filtros);
  }

  /**
   * Verifica todos os conflitos (expediente, grade do profissional, bloqueio pontual,
   * sobreposição de profissional e sobreposição de paciente) para uma data e faixa horária.
   */
  verificarDisponibilidadeSlot({
    pacienteId,
    profissionalId,
    data,
    horaInicio,
    horaFim = null,
    ignorarIds = [],
  }) {
    exigirData(data, 'data');
    exigirHora(horaInicio, 'horário inicial');
    const config = this.configuracaoService ? this.configuracaoService.obter() : null;
    const duracaoPadrao = config ? config.duracaoPadraoMin : 30;
    const fim = horaFim || somarMinutos(horaInicio, duracaoPadrao);
    exigirHora(fim, 'horário final');

    const motivos = [];

    if (config && !config.dentroDoExpediente(data, horaInicio, fim)) {
      motivos.push('Fora do horário de funcionamento da clínica');
    }

    if (this.profissionalRepo && profissionalId) {
      const prof = this.profissionalRepo.buscarPorId(Number(profissionalId));
      if (!prof || !prof.ativo) {
        motivos.push('Profissional inativo ou não encontrado');
      } else if (prof.disponibilidades && prof.disponibilidades.length > 0 && !prof.atendeEm(data, horaInicio, fim)) {
        motivos.push('Fora da grade semanal de disponibilidade do profissional');
      }
    }

    if (this.bloqueioRepo && profissionalId) {
      const bloqueios = this.bloqueioRepo.listarPorProfissionalEPeriodo(Number(profissionalId), data, data);
      const blq = bloqueios.find((b) => b.sobrepoe(data, horaInicio, fim));
      if (blq) {
        motivos.push(`Bloqueio de agenda do profissional (${blq.motivo})`);
      }
    }

    const doDia = this.agendamentoRepo.listarPorData({ data });
    for (const existente of doDia) {
      if (ignorarIds.includes(existente.id)) continue;
      if (
        existente.conflitaCom({
          data,
          horaInicio,
          horaFim: fim,
          profissionalId,
          pacienteId: null,
        }) &&
        Number(existente.profissionalId) === Number(profissionalId)
      ) {
        motivos.push(`Horário já ocupado para este profissional (${existente.pacienteNome || 'outro paciente'})`);
      } else if (
        pacienteId &&
        Number(existente.pacienteId) === Number(pacienteId) &&
        existente.conflitaCom({
          data,
          horaInicio,
          horaFim: fim,
          profissionalId: existente.profissionalId,
          pacienteId,
        })
      ) {
        motivos.push('O paciente já possui outro agendamento neste mesmo horário');
      }
    }

    return {
      disponivel: motivos.length === 0,
      data,
      dataBR: formatarDataBR(data),
      horaInicio,
      horaFim: fim,
      motivos,
    };
  }

  /**
   * Pré-valida conflitos para um agendamento único ou série de recorrência semanal (RN-04).
   */
  preValidar({
    pacienteId,
    profissionalId,
    data,
    horaInicio,
    horaFim = null,
    recorrente = false,
    quantidadeSemanas = 1,
    ignorarIds = [],
  }) {
    const config = this.configuracaoService ? this.configuracaoService.obter() : null;
    const duracao = config ? config.duracaoPadraoMin : 30;
    const fim = horaFim || somarMinutos(horaInicio, duracao);

    let datas = [data];
    if (recorrente) {
      const serie = new SerieRecorrencia({
        pacienteId: pacienteId || 1,
        profissionalId: profissionalId || 1,
        dataInicio: data,
        horaInicio,
        horaFim: fim,
        quantidadeSemanas: Number(quantidadeSemanas) || 4,
      });
      datas = serie.gerarDatas();
    }

    const avaliacoes = datas.map((dt) =>
      this.verificarDisponibilidadeSlot({
        pacienteId,
        profissionalId,
        data: dt,
        horaInicio,
        horaFim: fim,
        ignorarIds,
      })
    );
    const conflitos = avaliacoes.filter((a) => !a.disponivel);
    return {
      valido: conflitos.length === 0,
      totalDatas: datas.length,
      datas,
      conflitos,
    };
  }

  #validarEntidadesAtivas(pacienteId, profissionalId) {
    if (this.pacienteRepo) {
      const pac = this.pacienteRepo.buscarPorId(Number(pacienteId));
      if (!pac) throw new ErroNaoEncontrado('Paciente');
      if (!pac.ativo) throw new ErroValidacao('Não é permitido agendar para um paciente inativo.');
    }
    if (this.profissionalRepo) {
      const prof = this.profissionalRepo.buscarPorId(Number(profissionalId));
      if (!prof) throw new ErroNaoEncontrado('Profissional');
      if (!prof.ativo) throw new ErroValidacao('Não é permitido agendar para um profissional inativo.');
    }
  }

  /**
   * RF-AGE-01 / RF-AGE-02 / RF-AGE-03: Registra agendamento avulso ou com recorrência semanal.
   */
  agendar(dados, executor = { id: 1 }) {
    const {
      pacienteId,
      profissionalId,
      data,
      horaInicio,
      horaFim = null,
      recorrente = false,
      quantidadeSemanas = 4,
      status = StatusAgendamento.AGENDADO,
    } = dados || {};

    this.#validarEntidadesAtivas(pacienteId, profissionalId);
    const config = this.configuracaoService ? this.configuracaoService.obter() : null;
    const duracao = config ? config.duracaoPadraoMin : 30;
    const fim = horaFim || (horaInicio ? somarMinutos(horaInicio, duracao) : null);
    const criadoEm = dataHoraLocalISO(this.relogio());

    if (!recorrente) {
      const novo = new Agendamento({
        pacienteId,
        profissionalId,
        data,
        horaInicio,
        horaFim: fim,
        duracaoMin: duracao,
        status,
        criadoEm,
      });
      novo.validar();

      const validacao = this.preValidar({
        pacienteId,
        profissionalId,
        data,
        horaInicio,
        horaFim: novo.horaFim,
        recorrente: false,
      });
      if (!validacao.valido) {
        const primeiro = validacao.conflitos[0];
        throw new ErroConflito(
          `Conflito em ${primeiro.dataBR} às ${primeiro.horaInicio}: ${primeiro.motivos.join('; ')}.`,
          validacao.conflitos
        );
      }

      const salvo = this.agendamentoRepo.salvar(novo);
      if (this.auditoria) {
        this.auditoria.registrar(executor, OperacaoAuditoria.CRIACAO, {
          agendamentoId: salvo.id,
          detalhes: { tipo: 'AVULSO', data: salvo.data, horaInicio: salvo.horaInicio, profissionalId: salvo.profissionalId, pacienteId: salvo.pacienteId },
        });
      }
      if (this.notificador) {
        this.notificador.enviarConfirmacao(salvo);
      }
      return { tipo: 'AVULSO', agendamento: salvo, agendamentos: [salvo] };
    }

    // Recorrência semanal (RF-AGE-02 / RN-04)
    const serie = new SerieRecorrencia({
      pacienteId,
      profissionalId,
      dataInicio: data,
      horaInicio,
      horaFim: fim,
      duracaoMin: duracao,
      quantidadeSemanas: Number(quantidadeSemanas),
    });
    const ocorrencias = serie.gerarOcorrencias({ status, criadoEm });

    const validacao = this.preValidar({
      pacienteId,
      profissionalId,
      data,
      horaInicio,
      horaFim: serie.horaFim,
      recorrente: true,
      quantidadeSemanas: serie.quantidadeSemanas,
    });
    if (!validacao.valido) {
      const datasStr = validacao.conflitos.map((c) => `${c.dataBR} (${c.motivos[0]})`).join(', ');
      throw new ErroConflito(
        `Conflito detectado nas datas da recorrência semanal: ${datasStr}.`,
        validacao.conflitos
      );
    }

    const resultado = this.agendamentoRepo.salvarSerieComOcorrencias(serie, ocorrencias);
    if (this.auditoria) {
      this.auditoria.registrar(executor, OperacaoAuditoria.CRIACAO, {
        agendamentoId: resultado.agendamentos[0].id,
        detalhes: {
          tipo: 'RECORRENTE_SEMANAL',
          serieId: resultado.serie.id,
          quantidadeSemanas: serie.quantidadeSemanas,
          dataInicio: serie.dataInicio,
          dataFim: serie.dataFim,
          horaInicio: serie.horaInicio,
        },
      });
    }
    if (this.notificador) {
      this.notificador.enviarConfirmacao(resultado.agendamentos[0]);
    }
    return { tipo: 'RECORRENTE_SEMANAL', serie: resultado.serie, agendamentos: resultado.agendamentos };
  }

  /**
   * RF-AGE-04: Remarca apenas o atendimento selecionado ou este e os próximos da série recorrente.
   */
  remarcar(id, { novaData, novaHoraInicio, novaHoraFim = null, novoProfissionalId = null, escopo = EscopoAlteracao.APENAS_ESTE }, executor = { id: 1 }) {
    const atual = this.obter(id);
    const config = this.configuracaoService ? this.configuracaoService.obter() : null;
    const duracao = config ? config.duracaoPadraoMin : 30;
    const profAlvo = novoProfissionalId ? Number(novoProfissionalId) : atual.profissionalId;
    const fimAlvo = novaHoraFim || somarMinutos(novaHoraInicio, duracao);

    if (escopo === EscopoAlteracao.ESTE_E_PROXIMOS && atual.serieId) {
      const futuros = this.agendamentoRepo.listarPorSerieAPartirDe(atual.serieId, atual.data);
      const deslocamentoDias = diferencaDias(atual.data, novaData);
      const idsIgnorar = futuros.map((f) => f.id);

      const plano = futuros.map((item) => ({
        item,
        dataAlvo: adicionarDias(item.data, deslocamentoDias),
      }));

      const conflitos = [];
      for (const { dataAlvo } of plano) {
        const av = this.verificarDisponibilidadeSlot({
          pacienteId: atual.pacienteId,
          profissionalId: profAlvo,
          data: dataAlvo,
          horaInicio: novaHoraInicio,
          horaFim: fimAlvo,
          ignorarIds: idsIgnorar,
        });
        if (!av.disponivel) conflitos.push(av);
      }
      if (conflitos.length > 0) {
        throw new ErroConflito(
          `Não foi possível remarcar a série: conflito em ${conflitos.map((c) => c.dataBR).join(', ')}.`,
          conflitos
        );
      }

      const atualizados = plano.map(({ item, dataAlvo }) => {
        item.remarcar({
          novaData: dataAlvo,
          novaHoraInicio,
          novaHoraFim: fimAlvo,
          novoProfissionalId: profAlvo,
        });
        return this.agendamentoRepo.salvar(item);
      });

      if (this.auditoria) {
        this.auditoria.registrar(executor, OperacaoAuditoria.REMARCACAO, {
          agendamentoId: atual.id,
          detalhes: {
            escopo: EscopoAlteracao.ESTE_E_PROXIMOS,
            serieId: atual.serieId,
            quantidadeAfetada: atualizados.length,
            novaDataInicial: novaData,
            novaHoraInicio,
          },
        });
      }
      return { escopo: EscopoAlteracao.ESTE_E_PROXIMOS, agendamentos: atualizados };
    }

    // Remarcação individual (APENAS_ESTE)
    const av = this.verificarDisponibilidadeSlot({
      pacienteId: atual.pacienteId,
      profissionalId: profAlvo,
      data: novaData,
      horaInicio: novaHoraInicio,
      horaFim: fimAlvo,
      ignorarIds: [atual.id],
    });
    if (!av.disponivel) {
      throw new ErroConflito(
        `Horário indisponível em ${av.dataBR} às ${novaHoraInicio}: ${av.motivos.join('; ')}.`,
        [av]
      );
    }

    const antes = { data: atual.data, horaInicio: atual.horaInicio, profissionalId: atual.profissionalId };
    atual.remarcar({
      novaData,
      novaHoraInicio,
      novaHoraFim: fimAlvo,
      novoProfissionalId: profAlvo,
    });
    const salvo = this.agendamentoRepo.salvar(atual);

    if (this.auditoria) {
      this.auditoria.registrar(executor, OperacaoAuditoria.REMARCACAO, {
        agendamentoId: salvo.id,
        detalhes: { escopo: EscopoAlteracao.APENAS_ESTE, antes, depois: { data: salvo.data, horaInicio: salvo.horaInicio, profissionalId: salvo.profissionalId } },
      });
    }
    return { escopo: EscopoAlteracao.APENAS_ESTE, agendamento: salvo, agendamentos: [salvo] };
  }

  /**
   * RF-AGE-05: Cancela um atendimento único ou encerra toda a série recorrente futura.
   */
  cancelar(
    id,
    {
      motivo = 'Cancelado pela recepção',
      escopo = EscopoAlteracao.APENAS_ESTE,
      exigirAntecedencia24h = false,
      agora = null,
    } = {},
    executor = { id: 1 }
  ) {
    const atual = this.obter(id);
    const instante = agora || this.relogio();

    if (escopo === EscopoAlteracao.ESTE_E_PROXIMOS && atual.serieId) {
      const futuros = this.agendamentoRepo.listarPorSerieAPartirDe(atual.serieId, atual.data);
      const cancelados = futuros.map((item) => {
        item.cancelar({ motivo, agora: instante, exigirAntecedencia24h });
        return this.agendamentoRepo.salvar(item);
      });
      this.agendamentoRepo.atualizarAtivaSerie(atual.serieId, false);
      if (this.auditoria) {
        this.auditoria.registrar(executor, OperacaoAuditoria.CANCELAMENTO, {
          agendamentoId: atual.id,
          detalhes: { escopo: EscopoAlteracao.ESTE_E_PROXIMOS, serieId: atual.serieId, quantidadeCancelada: cancelados.length, motivo },
        });
      }
      if (this.notificador) {
        this.notificador.enviarCancelamento(atual);
      }
      return { escopo: EscopoAlteracao.ESTE_E_PROXIMOS, agendamentos: cancelados };
    }

    atual.cancelar({ motivo, agora: instante, exigirAntecedencia24h });
    const salvo = this.agendamentoRepo.salvar(atual);
    if (this.auditoria) {
      this.auditoria.registrar(executor, OperacaoAuditoria.CANCELAMENTO, {
        agendamentoId: salvo.id,
        detalhes: { escopo: EscopoAlteracao.APENAS_ESTE, data: salvo.data, horaInicio: salvo.horaInicio, motivo: salvo.motivoCancelamento },
      });
    }
    if (this.notificador) {
      this.notificador.enviarCancelamento(salvo);
    }
    return { escopo: EscopoAlteracao.APENAS_ESTE, agendamento: salvo, agendamentos: [salvo] };
  }

  /** RF-AGE-06: Atualiza o status do atendimento (CONFIRMADO, REALIZADO, FALTA_PACIENTE). */
  alterarStatus(id, { status, motivo = null }, executor = { id: 1 }) {
    const atual = this.obter(id);
    const anterior = atual.status;
    atual.alterarStatus(status, { motivo });
    const salvo = this.agendamentoRepo.salvar(atual);
    if (this.auditoria) {
      this.auditoria.registrar(executor, OperacaoAuditoria.ALTERACAO_STATUS, {
        agendamentoId: salvo.id,
        detalhes: { statusAnterior: anterior, statusNovo: salvo.status },
      });
    }
    return salvo;
  }

  /** RF-VIS-04: Emite resumo operacional por período e profissional. */
  gerarRelatorio({ dataInicio, dataFim, profissionalId = null }) {
    exigirData(dataInicio, 'data inicial');
    exigirData(dataFim, 'data final');
    const lista = this.agendamentoRepo.listarPorPeriodo({ dataInicio, dataFim, profissionalId });
    const contagem = {
      total: lista.length,
      AGENDADO: 0,
      CONFIRMADO: 0,
      REALIZADO: 0,
      FALTA_PACIENTE: 0,
      CANCELADO: 0,
      recorrentes: 0,
      avulsos: 0,
    };
    for (const item of lista) {
      contagem[item.status] = (contagem[item.status] || 0) + 1;
      if (item.serieId) contagem.recorrentes += 1;
      else contagem.avulsos += 1;
    }
    const ativosOuConcluidos = contagem.AGENDADO + contagem.CONFIRMADO + contagem.REALIZADO;
    contagem.taxaAproveitamento =
      lista.length > 0 ? Math.round((ativosOuConcluidos / lista.length) * 100) : 0;
    return { filtro: { dataInicio, dataFim, profissionalId }, resumo: contagem, agendamentos: lista };
  }
}

module.exports = AgendamentoService;
