const { SerieRecorrencia } = require('../src/domain/SerieRecorrencia');

describe('SerieRecorrencia — Geração de recorrência semanal (RF-AGE-02 / RN-04)', () => {
  test('gera as datas semanais exatas a cada 7 dias para uma série de 4 semanas', () => {
    const serie = new SerieRecorrencia({
      pacienteId: 1,
      profissionalId: 2,
      dataInicio: '2026-11-18',
      horaInicio: '09:00',
      duracaoMin: 30,
      quantidadeSemanas: 4,
    });

    const datas = serie.gerarDatas();

    expect(datas).toEqual(['2026-11-18', '2026-11-25', '2026-12-02', '2026-12-09']);
    expect(serie.dataFim).toBe('2026-12-09');
    expect(serie.diaSemana).toBe(3); // Quarta-feira
  });

  test('aceita os valores-limite de 2 semanas (mínimo) e 52 semanas (máximo)', () => {
    const minSerie = new SerieRecorrencia({
      pacienteId: 1,
      profissionalId: 2,
      dataInicio: '2026-11-18',
      horaInicio: '09:00',
      quantidadeSemanas: 2,
    });
    const maxSerie = new SerieRecorrencia({
      pacienteId: 1,
      profissionalId: 2,
      dataInicio: '2026-11-18',
      horaInicio: '09:00',
      quantidadeSemanas: 52,
    });

    expect(minSerie.gerarOcorrencias()).toHaveLength(2);
    expect(maxSerie.gerarOcorrencias()).toHaveLength(52);
  });

  test('recusa série com menos de 2 semanas (1 semana) ou mais de 52 semanas (53 semanas)', () => {
    const invalidaMenor = new SerieRecorrencia({
      pacienteId: 1,
      profissionalId: 2,
      dataInicio: '2026-11-18',
      horaInicio: '09:00',
      quantidadeSemanas: 1,
    });
    const invalidaMaior = new SerieRecorrencia({
      pacienteId: 1,
      profissionalId: 2,
      dataInicio: '2026-11-18',
      horaInicio: '09:00',
      quantidadeSemanas: 53,
    });

    expect(() => invalidaMenor.validar()).toThrow('entre 2 e 52 semanas');
    expect(() => invalidaMaior.validar()).toThrow('entre 2 e 52 semanas');
  });
});
