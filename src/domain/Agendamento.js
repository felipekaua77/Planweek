const { StatusAgendamento, STATUS_ATIVOS } = require('./enums');
const { ErroValidacao } = require('./erros');
const { exigirData, exigirHora, paraMinutos, somarMinutos, intervalosSobrepoem } = require('./datas');

const ANTECEDENCIA_MINIMA_MIN = 24 * 60; // 1440 minutos (24 horas)

/**
 * Entidade de domínio Agendamento (RF-AGE-01 a RF-AGE-06, RN-01, RN-02, RN-05).
 * Não acessa banco de dados diretamente, permitindo testes unitários rápidos e isolados.
 */
class Agendamento {
  constructor({
    id = null,
    pacienteId,
    profissionalId,
    serieId = null,
    data,
    horaInicio,
    horaFim = null,
    duracaoMin = 30,
    status = StatusAgendamento.AGENDADO,
    motivoCancelamento = null,
    criadoEm = null,
    pacienteNome = null,
    profissionalNome = null,
    profissionalCor = null,
  }) {
    this.id = id;
    this.pacienteId = pacienteId ? Number(pacienteId) : null;
    this.profissionalId = profissionalId ? Number(profissionalId) : null;
    this.serieId = serieId ? Number(serieId) : null;
    this.data = data;
    this.horaInicio = horaInicio;
    this.duracaoMin = Number(duracaoMin) || 30;
    this.horaFim = horaFim || (horaInicio ? somarMinutos(horaInicio, this.duracaoMin) : null);
    this.status = status;
    this.motivoCancelamento = motivoCancelamento ? String(motivoCancelamento).trim() : null;
    this.criadoEm = criadoEm || new Date().toISOString();
    this.pacienteNome = pacienteNome;
    this.profissionalNome = profissionalNome;
    this.profissionalCor = profissionalCor;
  }

  validar() {
    if (!this.pacienteId) throw new ErroValidacao('Selecione o paciente do agendamento.');
    if (!this.profissionalId) throw new ErroValidacao('Selecione o profissional do agendamento.');
    exigirData(this.data, 'data do agendamento');
    exigirHora(this.horaInicio, 'horário inicial');
    exigirHora(this.horaFim, 'horário final');
    if (paraMinutos(this.horaInicio) >= paraMinutos(this.horaFim)) {
      throw new ErroValidacao('O horário inicial deve ser anterior ao horário final.');
    }
    if (!Object.values(StatusAgendamento).includes(this.status)) {
      throw new ErroValidacao('Status de agendamento inválido.');
    }
    return true;
  }

  /** Retorna true se o agendamento ocupa vaga na agenda (AGENDADO ou CONFIRMADO — RN-01). */
  estaAtivo() {
    return STATUS_ATIVOS.includes(this.status);
  }

  /**
   * RF-AGE-03 / RN-01: Verifica se um novo horário conflita com este agendamento.
   * Horários adjacentes (ex.: termina às 09:30 e o outro começa às 09:30) NÃO conflitam.
   * Agendamentos cancelados também não geram conflito.
   */
  conflitaCom({ data, horaInicio, horaFim = null, duracaoMin = 30, profissionalId = null, pacienteId = null }) {
    if (!this.estaAtivo() || data !== this.data) return false;

    const mesmoProfissional = profissionalId == null || Number(profissionalId) === this.profissionalId;
    const mesmoPaciente = pacienteId != null && Number(pacienteId) === this.pacienteId;
    if (!mesmoProfissional && !mesmoPaciente) return false;

    const fimComparado = horaFim || somarMinutos(horaInicio, duracaoMin);
    return intervalosSobrepoem(horaInicio, fimComparado, this.horaInicio, this.horaFim);
  }

  /**
   * RF-AGE-04: Remarca data, horário ou profissional de um agendamento ativo.
   */
  remarcar({ novaData, novaHoraInicio, novaHoraFim = null, duracaoMin = 30, novoProfissionalId = null }) {
    if (this.status === StatusAgendamento.CANCELADO) {
      throw new ErroValidacao('Não é possível remarcar um agendamento cancelado.');
    }
    if (this.status === StatusAgendamento.REALIZADO) {
      throw new ErroValidacao('Não é possível remarcar um atendimento já realizado.');
    }
    exigirData(novaData, 'nova data');
    exigirHora(novaHoraInicio, 'novo horário inicial');
    const fimCalculado = novaHoraFim || somarMinutos(novaHoraInicio, duracaoMin);
    exigirHora(fimCalculado, 'novo horário final');
    if (paraMinutos(novaHoraInicio) >= paraMinutos(fimCalculado)) {
      throw new ErroValidacao('O novo horário inicial deve ser anterior ao horário final.');
    }
    this.data = novaData;
    this.horaInicio = novaHoraInicio;
    this.horaFim = fimCalculado;
    if (novoProfissionalId) this.profissionalId = Number(novoProfissionalId);
    return this;
  }

  /**
   * RF-AGE-05: Cancela o agendamento exigindo motivo e liberando o horário.
   * Quando `agora` e `exigirAntecedencia24h` são fornecidos, valida antecedência mínima de 24h (1440 min).
   */
  cancelar({ motivo = 'Cancelado a pedido', agora = null, exigirAntecedencia24h = false } = {}) {
    if (this.status === StatusAgendamento.CANCELADO) {
      throw new ErroValidacao('Agendamento já cancelado.');
    }
    if (this.status === StatusAgendamento.REALIZADO) {
      throw new ErroValidacao('Não é possível cancelar um atendimento já realizado.');
    }
    const textoMotivo = typeof motivo === 'string' ? motivo.trim() : '';
    if (!textoMotivo || textoMotivo.length < 3 || textoMotivo.length > 300) {
      throw new ErroValidacao('Informe o motivo do cancelamento (mínimo de 3 e máximo de 300 caracteres).');
    }
    if (exigirAntecedencia24h && agora instanceof Date) {
      const inicio = new Date(`${this.data}T${this.horaInicio}:00`);
      const faltamMin = (inicio - agora) / 60000;
      if (faltamMin < ANTECEDENCIA_MINIMA_MIN) {
        throw new ErroValidacao('Cancelamento fora do prazo mínimo de 24 horas de antecedência.');
      }
    }
    this.status = StatusAgendamento.CANCELADO;
    this.motivoCancelamento = textoMotivo;
    return this;
  }

  /** RF-AGE-06: Atualiza a situação operacional do atendimento. */
  alterarStatus(novoStatus, { motivo = null } = {}) {
    if (!Object.values(StatusAgendamento).includes(novoStatus)) {
      throw new ErroValidacao('Status de agendamento inválido.');
    }
    if (novoStatus === StatusAgendamento.CANCELADO) {
      return this.cancelar({ motivo: motivo || 'Cancelado pela recepção' });
    }
    if (this.status === StatusAgendamento.CANCELADO) {
      throw new ErroValidacao('Agendamento cancelado não pode mudar de status.');
    }
    this.status = novoStatus;
    return this;
  }
}

module.exports = { Agendamento, ANTECEDENCIA_MINIMA_MIN };
