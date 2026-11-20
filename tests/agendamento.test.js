const { Agendamento } = require('../src/domain/Agendamento');
const { StatusAgendamento } = require('../src/domain/enums');

function criarAgendamentoBase(campos = {}) {
  return new Agendamento({
    id: 1,
    pacienteId: 10,
    profissionalId: 20,
    data: '2026-11-18',
    horaInicio: '09:00',
    duracaoMin: 30,
    status: StatusAgendamento.CONFIRMADO,
    ...campos,
  });
}

describe('Classe 1 do Planweek: Agendamento (RF-AGE-01, RF-AGE-03 a 06, RN-01, RN-02)', () => {
  describe('Agendamento.conflitaCom — Prevenção de sobreposição de horários (RF-AGE-03 / RN-01)', () => {
    test('acusa conflito quando o novo pedido cai dentro do bloco de 30 minutos ocupado pelo mesmo profissional', () => {
      // Arrange
      const agendamento = criarAgendamentoBase();

      // Act
      const conflito = agendamento.conflitaCom({
        data: '2026-11-18',
        horaInicio: '09:10',
        duracaoMin: 20,
        profissionalId: 20,
      });

      // Assert
      expect(conflito).toBe(true);
    });

    test('não acusa conflito no limite exato quando o próximo atendimento começa às 09:30 (minuto em que o anterior termina)', () => {
      const agendamento = criarAgendamentoBase({ horaInicio: '09:00', duracaoMin: 30 });

      const conflito = agendamento.conflitaCom({
        data: '2026-11-18',
        horaInicio: '09:30',
        duracaoMin: 30,
        profissionalId: 20,
      });

      expect(conflito).toBe(false);
    });

    test('acusa conflito no limite de 1 minuto de sobreposição (pedido das 08:31 às 09:01 contra 09:00 às 09:30)', () => {
      const agendamento = criarAgendamentoBase({ horaInicio: '09:00', duracaoMin: 30 });

      const conflito = agendamento.conflitaCom({
        data: '2026-11-18',
        horaInicio: '08:31',
        duracaoMin: 30,
        profissionalId: 20,
      });

      expect(conflito).toBe(true);
    });

    test('não acusa conflito quando o agendamento existente está CANCELADO ou é em outra data', () => {
      const cancelado = criarAgendamentoBase({ status: StatusAgendamento.CANCELADO });
      const ativo = criarAgendamentoBase();

      expect(
        cancelado.conflitaCom({ data: '2026-11-18', horaInicio: '09:00', duracaoMin: 30, profissionalId: 20 })
      ).toBe(false);
      expect(
        ativo.conflitaCom({ data: '2026-11-19', horaInicio: '09:00', duracaoMin: 30, profissionalId: 20 })
      ).toBe(false);
    });

    test('acusa conflito quando o mesmo paciente tenta agendar com outro profissional no mesmo horário', () => {
      const agendamento = criarAgendamentoBase({ pacienteId: 10, profissionalId: 20 });

      const conflitoPaciente = agendamento.conflitaCom({
        data: '2026-11-18',
        horaInicio: '09:00',
        duracaoMin: 30,
        profissionalId: 99,
        pacienteId: 10,
      });

      expect(conflitoPaciente).toBe(true);
    });
  });

  describe('Agendamento.cancelar — Motivo obrigatório e valor-limite de 24h (RF-AGE-05)', () => {
    test('cancela normalmente com dois dias (2880 min) de antecedência e registra o motivo', () => {
      // Arrange
      const agendamento = criarAgendamentoBase();
      const agora = new Date('2026-11-16T09:00:00');

      // Act
      agendamento.cancelar({ motivo: 'Viagem do paciente', agora, exigirAntecedencia24h: true });

      // Assert
      expect(agendamento.status).toBe(StatusAgendamento.CANCELADO);
      expect(agendamento.motivoCancelamento).toBe('Viagem do paciente');
    });

    test('permite o cancelamento no valor-limite exato de 1440 minutos (24h00min antes)', () => {
      const agendamento = criarAgendamentoBase({ data: '2026-11-18', horaInicio: '09:00' });
      const agora = new Date('2026-11-17T09:00:00');

      agendamento.cancelar({ motivo: 'Solicitação dentro do prazo limite', agora, exigirAntecedencia24h: true });

      expect(agendamento.status).toBe(StatusAgendamento.CANCELADO);
    });

    test('permite o cancelamento com 1441 minutos (24h01min) de antecedência', () => {
      const agendamento = criarAgendamentoBase({ data: '2026-11-18', horaInicio: '09:00' });
      const agora = new Date('2026-11-17T08:59:00');

      agendamento.cancelar({ motivo: 'Solicitação com 24h01min', agora, exigirAntecedencia24h: true });

      expect(agendamento.status).toBe(StatusAgendamento.CANCELADO);
    });

    test('recusa o cancelamento com 1439 minutos (23h59min) de antecedência quando a regra de 24h está ativa', () => {
      const agendamento = criarAgendamentoBase({ data: '2026-11-18', horaInicio: '09:00' });
      const agora = new Date('2026-11-17T09:01:00');

      expect(() =>
        agendamento.cancelar({ motivo: 'Fora do prazo', agora, exigirAntecedencia24h: true })
      ).toThrow('Cancelamento fora do prazo');
    });

    test('recusa cancelar duas vezes o mesmo agendamento ou sem informar motivo válido', () => {
      const agendamento = criarAgendamentoBase();
      expect(() => agendamento.cancelar({ motivo: '' })).toThrow('Informe o motivo do cancelamento');

      agendamento.cancelar({ motivo: 'Desistência confirmada' });
      expect(() => agendamento.cancelar({ motivo: 'Segunda tentativa' })).toThrow('Agendamento já cancelado');
    });
  });

  describe('Agendamento.remarcar e alterarStatus (RF-AGE-04 / RF-AGE-06)', () => {
    test('remarca data e horário recalculando automaticamente o término do bloco de 30 minutos', () => {
      const agendamento = criarAgendamentoBase({ data: '2026-11-18', horaInicio: '09:00' });

      agendamento.remarcar({ novaData: '2026-11-20', novaHoraInicio: '14:30', duracaoMin: 30 });

      expect(agendamento.data).toBe('2026-11-20');
      expect(agendamento.horaInicio).toBe('14:30');
      expect(agendamento.horaFim).toBe('15:00');
    });

    test('recusa remarcar um agendamento já cancelado ou já realizado', () => {
      const cancelado = criarAgendamentoBase({ status: StatusAgendamento.CANCELADO });
      const realizado = criarAgendamentoBase({ status: StatusAgendamento.REALIZADO });

      expect(() => cancelado.remarcar({ novaData: '2026-11-20', novaHoraInicio: '10:00' })).toThrow(
        'Não é possível remarcar um agendamento cancelado'
      );
      expect(() => realizado.remarcar({ novaData: '2026-11-20', novaHoraInicio: '10:00' })).toThrow(
        'Não é possível remarcar um atendimento já realizado'
      );
    });

    test('atualiza status para REALIZADO e impede alteração de agendamento cancelado', () => {
      const agendamento = criarAgendamentoBase();
      agendamento.alterarStatus(StatusAgendamento.REALIZADO);
      expect(agendamento.status).toBe(StatusAgendamento.REALIZADO);

      const cancelado = criarAgendamentoBase({ status: StatusAgendamento.CANCELADO });
      expect(() => cancelado.alterarStatus(StatusAgendamento.CONFIRMADO)).toThrow(
        'Agendamento cancelado não pode mudar de status'
      );
    });
  });
});
