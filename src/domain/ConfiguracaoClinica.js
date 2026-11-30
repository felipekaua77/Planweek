const { ErroValidacao } = require('./erros');
const { horaValida, paraMinutos, deMinutos, diaSemana, NOMES_DIAS } = require('./datas');

const DURACAO_MIN = 10;
const DURACAO_MAX = 240;

/**
 * Parâmetros de funcionamento da clínica (RF-CFG-01, RN-02, RN-03, RNF-SUP-03).
 * Duração padrão do atendimento: 30 minutos (configurável).
 */
class ConfiguracaoClinica {
  constructor({
    nomeClinica = 'Clínica',
    diasFuncionamento = [1, 2, 3, 4, 5, 6],
    horaAbertura = '08:00',
    horaFechamento = '18:00',
    duracaoPadraoMin = 30,
    tempoSessaoMin = 30,
  } = {}) {
    this.nomeClinica = typeof nomeClinica === 'string' ? nomeClinica.trim() : nomeClinica;
    this.diasFuncionamento = [...new Set((diasFuncionamento || []).map(Number))].sort((a, b) => a - b);
    this.horaAbertura = horaAbertura;
    this.horaFechamento = horaFechamento;
    this.duracaoPadraoMin = Number(duracaoPadraoMin);
    this.tempoSessaoMin = Number(tempoSessaoMin);
  }

  validar() {
    if (!this.nomeClinica || this.nomeClinica.length < 2 || this.nomeClinica.length > 120) {
      throw new ErroValidacao('Informe o nome da clínica (entre 2 e 120 caracteres).');
    }
    if (this.diasFuncionamento.length === 0 || this.diasFuncionamento.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
      throw new ErroValidacao('Selecione pelo menos um dia de funcionamento válido.');
    }
    if (!horaValida(this.horaAbertura) || !horaValida(this.horaFechamento)) {
      throw new ErroValidacao('Informe horários de abertura e fechamento no formato HH:MM (24h).');
    }
    if (paraMinutos(this.horaAbertura) >= paraMinutos(this.horaFechamento)) {
      throw new ErroValidacao('O horário de abertura deve ser anterior ao de fechamento.');
    }
    if (!Number.isInteger(this.duracaoPadraoMin) || this.duracaoPadraoMin < DURACAO_MIN || this.duracaoPadraoMin > DURACAO_MAX || this.duracaoPadraoMin % 5 !== 0) {
      throw new ErroValidacao(`A duração do atendimento deve ser múltipla de 5, entre ${DURACAO_MIN} e ${DURACAO_MAX} minutos.`);
    }
    if (this.duracaoPadraoMin > paraMinutos(this.horaFechamento) - paraMinutos(this.horaAbertura)) {
      throw new ErroValidacao('A duração do atendimento não cabe no expediente configurado.');
    }
    if (!Number.isInteger(this.tempoSessaoMin) || this.tempoSessaoMin < 5 || this.tempoSessaoMin > 480) {
      throw new ErroValidacao('O tempo de sessão por inatividade deve ficar entre 5 e 480 minutos.');
    }
    return true;
  }

  /** A clínica funciona na data informada? */
  funcionaNoDia(dataISO) {
    return this.diasFuncionamento.includes(diaSemana(dataISO));
  }

  /** O intervalo está dentro do dia e do horário de expediente? (RN-03) */
  dentroDoExpediente(dataISO, horaInicio, horaFim) {
    return (
      this.funcionaNoDia(dataISO) &&
      paraMinutos(horaInicio) >= paraMinutos(this.horaAbertura) &&
      paraMinutos(horaFim) <= paraMinutos(this.horaFechamento)
    );
  }

  /** Lista de horários de início dos blocos (ex.: 08:00, 08:30, ...). */
  gerarSlots() {
    const slots = [];
    const fim = paraMinutos(this.horaFechamento);
    for (let m = paraMinutos(this.horaAbertura); m + this.duracaoPadraoMin <= fim; m += this.duracaoPadraoMin) {
      slots.push(deMinutos(m));
    }
    return slots;
  }

  descricaoDias() {
    return this.diasFuncionamento.map((d) => NOMES_DIAS[d]).join(', ');
  }
}

module.exports = ConfiguracaoClinica;
