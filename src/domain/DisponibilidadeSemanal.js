const { ErroValidacao } = require('./erros');
const { exigirHora, paraMinutos, diaSemana, intervalosSobrepoem, NOMES_DIAS } = require('./datas');

/**
 * Faixa de atendimento semanal de um profissional (RF-PRO-02).
 * Ex.: terça-feira (2) das 08:00 às 12:00.
 */
class DisponibilidadeSemanal {
  constructor({ id = null, diaSemana: dia, horaInicio, horaFim }) {
    this.id = id;
    this.diaSemana = Number(dia);
    this.horaInicio = horaInicio;
    this.horaFim = horaFim;
  }

  validar() {
    if (!Number.isInteger(this.diaSemana) || this.diaSemana < 0 || this.diaSemana > 6) {
      throw new ErroValidacao('Dia da semana inválido na grade do profissional.');
    }
    exigirHora(this.horaInicio, 'horário inicial da grade');
    exigirHora(this.horaFim, 'horário final da grade');
    if (paraMinutos(this.horaInicio) >= paraMinutos(this.horaFim)) {
      throw new ErroValidacao(`Na grade de ${NOMES_DIAS[this.diaSemana]}, o início deve ser anterior ao fim.`);
    }
    return true;
  }

  /** A faixa cobre totalmente o intervalo na data informada? */
  cobre(dataISO, horaInicio, horaFim) {
    return (
      diaSemana(dataISO) === this.diaSemana &&
      paraMinutos(horaInicio) >= paraMinutos(this.horaInicio) &&
      paraMinutos(horaFim) <= paraMinutos(this.horaFim)
    );
  }

  sobrepoe(outra) {
    return this.diaSemana === outra.diaSemana && intervalosSobrepoem(this.horaInicio, this.horaFim, outra.horaInicio, outra.horaFim);
  }
}

module.exports = DisponibilidadeSemanal;
