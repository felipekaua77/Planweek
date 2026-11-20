const { Agendamento } = require('../domain/Agendamento');
const { SerieRecorrencia } = require('../domain/SerieRecorrencia');

const paraAgendamento = (row) =>
  row &&
  new Agendamento({
    id: row.id,
    pacienteId: row.paciente_id,
    profissionalId: row.profissional_id,
    serieId: row.serie_id,
    data: row.data,
    horaInicio: row.hora_inicio,
    horaFim: row.hora_fim,
    status: row.status,
    motivoCancelamento: row.motivo_cancelamento,
    criadoEm: row.criado_em,
    pacienteNome: row.paciente_nome || null,
    profissionalNome: row.profissional_nome || null,
    profissionalCor: row.profissional_cor || null,
  });

const paraSerie = (row) =>
  row &&
  new SerieRecorrencia({
    id: row.id,
    pacienteId: row.paciente_id,
    profissionalId: row.profissional_id,
    diaSemana: row.dia_semana,
    horaInicio: row.hora_inicio,
    horaFim: row.hora_fim,
    dataInicio: row.data_inicio,
    dataFim: row.data_fim,
    quantidadeSemanas: row.quantidade_semanas,
    ativa: row.ativa === 1,
  });

const SQL_SELECT_BASE = `
  SELECT a.*, p.nome_completo AS paciente_nome,
         pr.nome AS profissional_nome, pr.cor_agenda AS profissional_cor
  FROM agendamento a
  JOIN paciente p ON p.id = a.paciente_id
  JOIN profissional pr ON pr.id = a.profissional_id
`;

class AgendamentoRepository {
  constructor(db) {
    this.db = db;
  }

  buscarPorId(id) {
    return paraAgendamento(this.db.prepare(`${SQL_SELECT_BASE} WHERE a.id = ?`).get(id));
  }

  buscarSeriePorId(id) {
    return paraSerie(this.db.prepare('SELECT * FROM serie_recorrencia WHERE id = ?').get(id));
  }

  listarPorData({ data, profissionalId = null, pacienteId = null } = {}) {
    const cond = ['a.data = ?'];
    const params = [data];
    if (profissionalId) {
      cond.push('a.profissional_id = ?');
      params.push(Number(profissionalId));
    }
    if (pacienteId) {
      cond.push('a.paciente_id = ?');
      params.push(Number(pacienteId));
    }
    return this.db
      .prepare(`${SQL_SELECT_BASE} WHERE ${cond.join(' AND ')} ORDER BY a.hora_inicio`)
      .all(...params)
      .map(paraAgendamento);
  }

  listarAtivosPorProfissionalEData(profissionalId, data) {
    return this.db
      .prepare(
        `${SQL_SELECT_BASE}
         WHERE a.profissional_id = ? AND a.data = ? AND a.status IN ('AGENDADO','CONFIRMADO')
         ORDER BY a.hora_inicio`
      )
      .all(Number(profissionalId), data)
      .map(paraAgendamento);
  }

  listarPorPeriodo({ dataInicio, dataFim, profissionalId = null, pacienteId = null, status = null } = {}) {
    const cond = ['a.data BETWEEN ? AND ?'];
    const params = [dataInicio, dataFim];
    if (profissionalId) {
      cond.push('a.profissional_id = ?');
      params.push(Number(profissionalId));
    }
    if (pacienteId) {
      cond.push('a.paciente_id = ?');
      params.push(Number(pacienteId));
    }
    if (status) {
      cond.push('a.status = ?');
      params.push(status);
    }
    return this.db
      .prepare(`${SQL_SELECT_BASE} WHERE ${cond.join(' AND ')} ORDER BY a.data, a.hora_inicio`)
      .all(...params)
      .map(paraAgendamento);
  }

  listarPorSerieAPartirDe(serieId, dataAPartirDe) {
    return this.db
      .prepare(
        `${SQL_SELECT_BASE}
         WHERE a.serie_id = ? AND a.data >= ? AND a.status IN ('AGENDADO','CONFIRMADO')
         ORDER BY a.data, a.hora_inicio`
      )
      .all(Number(serieId), dataAPartirDe)
      .map(paraAgendamento);
  }

  salvar(agendamento) {
    const params = {
      paciente_id: agendamento.pacienteId,
      profissional_id: agendamento.profissionalId,
      serie_id: agendamento.serieId,
      data: agendamento.data,
      hora_inicio: agendamento.horaInicio,
      hora_fim: agendamento.horaFim,
      status: agendamento.status,
      motivo_cancelamento: agendamento.motivoCancelamento,
      criado_em: agendamento.criadoEm,
    };
    if (agendamento.id) {
      this.db
        .prepare(
          `UPDATE agendamento
           SET paciente_id=@paciente_id, profissional_id=@profissional_id, serie_id=@serie_id,
               data=@data, hora_inicio=@hora_inicio, hora_fim=@hora_fim,
               status=@status, motivo_cancelamento=@motivo_cancelamento
           WHERE id=@id`
        )
        .run({ ...params, id: agendamento.id });
      return this.buscarPorId(agendamento.id);
    }
    const info = this.db
      .prepare(
        `INSERT INTO agendamento
           (paciente_id, profissional_id, serie_id, data, hora_inicio, hora_fim, status, motivo_cancelamento, criado_em)
         VALUES (@paciente_id, @profissional_id, @serie_id, @data, @hora_inicio, @hora_fim, @status, @motivo_cancelamento, @criado_em)`
      )
      .run(params);
    return this.buscarPorId(info.lastInsertRowid);
  }

  /** Salva uma série recorrente e todas as suas ocorrências em uma transação atômica ACID. */
  salvarSerieComOcorrencias(serie, ocorrencias) {
    const transacao = this.db.transaction(() => {
      const infoSerie = this.db
        .prepare(
          `INSERT INTO serie_recorrencia
             (paciente_id, profissional_id, dia_semana, hora_inicio, hora_fim, data_inicio, data_fim, quantidade_semanas, ativa)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          serie.pacienteId,
          serie.profissionalId,
          serie.diaSemana,
          serie.horaInicio,
          serie.horaFim,
          serie.dataInicio,
          serie.dataFim,
          serie.quantidadeSemanas,
          serie.ativa ? 1 : 0
        );
      const serieId = Number(infoSerie.lastInsertRowid);
      const ids = [];
      for (const ag of ocorrencias) {
        ag.serieId = serieId;
        const salvo = this.salvar(ag);
        ids.push(salvo.id);
      }
      return { serie: this.buscarSeriePorId(serieId), agendamentos: ids.map((id) => this.buscarPorId(id)) };
    });
    return transacao();
  }

  atualizarAtivaSerie(serieId, ativa) {
    this.db.prepare('UPDATE serie_recorrencia SET ativa = ? WHERE id = ?').run(ativa ? 1 : 0, Number(serieId));
    return this.buscarSeriePorId(serieId);
  }
}

module.exports = AgendamentoRepository;
