const { ErroValidacao } = require('./erros');
const { StatusAgendamento } = require('./enums');
const { exigirData, exigirHora, paraMinutos, somarMinutos, diaSemana, adicionarDias } = require('./datas');
const { Agendamento } = require('./Agendamento');

const MIN_SEMANAS = 2;
const MAX_SEMANAS = 52;

/**
 * Série de Recorrência Semanal (RF-AGE-02, RN-04, RNF-RES-06).
 * Gera e agrupa ocorrências semanais para pacientes em tratamento contínuo.
 */
class SerieRecorrencia {
  constructor({
    id = null,
    pacienteId,
    profissionalId,
    dataInicio,
    horaInicio,
    horaFim = null,
    duracaoMin = 30,
    quantidadeSemanas = 4,
    diaSemana: dia = null,
    dataFim = null,
    ativa = true,
  }) {
    this.id = id;
    this.pacienteId = pacienteId ? Number(pacienteId) : null;
    this.profissionalId = profissionalId ? Number(profissionalId) : null;
    this.dataInicio = dataInicio;
    this.horaInicio = horaInicio;
    this.duracaoMin = Number(duracaoMin) || 30;
    this.horaFim = horaFim || (horaInicio ? somarMinutos(horaInicio, this.duracaoMin) : null);
    this.quantidadeSemanas = Number(quantidadeSemanas);
    this.diaSemana = dia != null ? Number(dia) : dataInicio ? diaSemana(dataInicio) : null;
    this.dataFim =
      dataFim ||
      (dataInicio && Number.isInteger(this.quantidadeSemanas) && this.quantidadeSemanas >= 1
        ? adicionarDias(dataInicio, (this.quantidadeSemanas - 1) * 7)
        : null);
    this.ativa = Boolean(ativa);
  }

  validar() {
    if (!this.pacienteId) throw new ErroValidacao('Selecione o paciente da recorrência semanal.');
    if (!this.profissionalId) throw new ErroValidacao('Selecione o profissional da recorrência semanal.');
    exigirData(this.dataInicio, 'data inicial da recorrência');
    exigirHora(this.horaInicio, 'horário inicial da recorrência');
    exigirHora(this.horaFim, 'horário final da recorrência');
    if (paraMinutos(this.horaInicio) >= paraMinutos(this.horaFim)) {
      throw new ErroValidacao('O horário inicial da recorrência deve ser anterior ao horário final.');
    }
    if (
      !Number.isInteger(this.quantidadeSemanas) ||
      this.quantidadeSemanas < MIN_SEMANAS ||
      this.quantidadeSemanas > MAX_SEMANAS
    ) {
      throw new ErroValidacao(
        `A recorrência semanal deve ter entre ${MIN_SEMANAS} e ${MAX_SEMANAS} semanas.`
      );
    }
    this.diaSemana = diaSemana(this.dataInicio);
    this.dataFim = adicionarDias(this.dataInicio, (this.quantidadeSemanas - 1) * 7);
    return true;
  }

  /** Lista todas as datas ('AAAA-MM-DD') que compõem a série semanal. */
  gerarDatas() {
    this.validar();
    const datas = [];
    for (let i = 0; i < this.quantidadeSemanas; i += 1) {
      datas.push(adicionarDias(this.dataInicio, i * 7));
    }
    return datas;
  }

  /** Instancia os objetos Agendamento para cada semana da série. */
  gerarOcorrencias({ status = StatusAgendamento.AGENDADO, criadoEm = null } = {}) {
    return this.gerarDatas().map(
      (data) =>
        new Agendamento({
          pacienteId: this.pacienteId,
          profissionalId: this.profissionalId,
          serieId: this.id,
          data,
          horaInicio: this.horaInicio,
          horaFim: this.horaFim,
          status,
          criadoEm,
        })
    );
  }

  encerrar() {
    this.ativa = false;
  }
}

module.exports = { SerieRecorrencia, MIN_SEMANAS, MAX_SEMANAS };
