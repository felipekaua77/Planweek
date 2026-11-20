const BloqueioAgenda = require('../domain/BloqueioAgenda');

const paraDominio = (row) =>
  row &&
  new BloqueioAgenda({
    id: row.id,
    profissionalId: row.profissional_id,
    data: row.data,
    horaInicio: row.hora_inicio,
    horaFim: row.hora_fim,
    motivo: row.motivo,
  });

class BloqueioRepository {
  constructor(db) {
    this.db = db;
  }

  buscarPorId(id) {
    return paraDominio(this.db.prepare('SELECT * FROM bloqueio_agenda WHERE id = ?').get(id));
  }

  listarPorProfissionalEPeriodo(profissionalId, dataInicio, dataFim) {
    return this.db
      .prepare(
        `SELECT * FROM bloqueio_agenda WHERE profissional_id = ? AND data BETWEEN ? AND ?
         ORDER BY data, hora_inicio`
      )
      .all(profissionalId, dataInicio, dataFim)
      .map(paraDominio);
  }

  salvar(bloqueio) {
    const info = this.db
      .prepare(
        'INSERT INTO bloqueio_agenda (profissional_id, data, hora_inicio, hora_fim, motivo) VALUES (?, ?, ?, ?, ?)'
      )
      .run(bloqueio.profissionalId, bloqueio.data, bloqueio.horaInicio, bloqueio.horaFim, bloqueio.motivo);
    return this.buscarPorId(info.lastInsertRowid);
  }

  remover(id) {
    return this.db.prepare('DELETE FROM bloqueio_agenda WHERE id = ?').run(id).changes > 0;
  }
}

module.exports = BloqueioRepository;
