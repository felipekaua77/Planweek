const { ErroValidacao } = require('./erros');
const { exigirData, exigirHora, paraMinutos, intervalosSobrepoem } = require('./datas');

/**
 * Bloqueio pontual da agenda de um profissional: férias, feriados, reuniões (RF-PRO-03).
 * Impede novos agendamentos no intervalo.
 */
class BloqueioAgenda {
  constructor({ id = null, profissionalId, data, horaInicio, horaFim, motivo }) {
    this.id = id;
    this.profissionalId = profissionalId ? Number(profissionalId) : null;
    this.data = data;
    this.horaInicio = horaInicio;
    this.horaFim = horaFim;
    this.motivo = typeof motivo === 'string' ? motivo.trim() : motivo;
  }

  validar() {
    if (!this.profissionalId) throw new ErroValidacao('Selecione o profissional do bloqueio.');
    exigirData(this.data, 'data do bloqueio');
    exigirHora(this.horaInicio, 'horário inicial do bloqueio');
    exigirHora(this.horaFim, 'horário final do bloqueio');
    if (paraMinutos(this.horaInicio) >= paraMinutos(this.horaFim)) {
      throw new ErroValidacao('O início do bloqueio deve ser anterior ao fim.');
    }
    if (!this.motivo || this.motivo.length < 3 || this.motivo.length > 200) {
      throw new ErroValidacao('Informe o motivo do bloqueio (entre 3 e 200 caracteres).');
    }
    return true;
  }

  sobrepoe(dataISO, horaInicio, horaFim) {
    return this.data === dataISO && intervalosSobrepoem(this.horaInicio, this.horaFim, horaInicio, horaFim);
  }
}

module.exports = BloqueioAgenda;
