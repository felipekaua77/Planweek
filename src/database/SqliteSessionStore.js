const session = require('express-session');

const TTL_PADRAO_MS = 24 * 60 * 60 * 1000; // 24 horas
const INTERVALO_LIMPEZA_ESCRITAS = 20;

/**
 * Store de sessão em SQLite (better-sqlite3) para o express-session (RNF-SEG-02).
 * Evita o uso do MemoryStore padrão em produção (que vaza memória e perde sessões ao reiniciar)
 * sem adicionar dependências externas nem timers em background.
 */
class SqliteSessionStore extends session.Store {
  constructor(db, { ttlPadraoMs = TTL_PADRAO_MS, relogio = () => Date.now() } = {}) {
    super();
    this.db = db;
    this.ttlPadraoMs = ttlPadraoMs;
    this.relogio = relogio;
    this.contadorEscritas = 0;

    this.stmtObter = db.prepare('SELECT sessao, expira_em FROM sessao_http WHERE sid = ?');
    this.stmtSalvar = db.prepare(`
      INSERT INTO sessao_http (sid, sessao, expira_em)
      VALUES (?, ?, ?)
      ON CONFLICT(sid) DO UPDATE SET sessao = excluded.sessao, expira_em = excluded.expira_em
    `);
    this.stmtRemover = db.prepare('DELETE FROM sessao_http WHERE sid = ?');
    this.stmtTouch = db.prepare('UPDATE sessao_http SET expira_em = ? WHERE sid = ?');
    this.stmtLimpar = db.prepare('DELETE FROM sessao_http WHERE expira_em <= ?');
  }

  _calcularExpiracao(sessao) {
    const agora = this.relogio();
    if (sessao && sessao.cookie) {
      if (sessao.cookie.expires) {
        const ts = new Date(sessao.cookie.expires).getTime();
        if (Number.isFinite(ts)) return ts;
      }
      if (typeof sessao.cookie.maxAge === 'number' && sessao.cookie.maxAge > 0) {
        return agora + sessao.cookie.maxAge;
      }
    }
    return agora + this.ttlPadraoMs;
  }

  limparExpiradas() {
    this.stmtLimpar.run(this.relogio());
  }

  get(sid, cb) {
    try {
      const linha = this.stmtObter.get(sid);
      if (!linha) return cb(null, null);
      if (linha.expira_em <= this.relogio()) {
        this.stmtRemover.run(sid);
        return cb(null, null);
      }
      return cb(null, JSON.parse(linha.sessao));
    } catch (erro) {
      return cb(erro);
    }
  }

  set(sid, sessao, cb = () => {}) {
    try {
      const expiraEm = this._calcularExpiracao(sessao);
      this.stmtSalvar.run(sid, JSON.stringify(sessao), expiraEm);
      this.contadorEscritas += 1;
      if (this.contadorEscritas >= INTERVALO_LIMPEZA_ESCRITAS) {
        this.contadorEscritas = 0;
        this.limparExpiradas();
      }
      return cb(null);
    } catch (erro) {
      return cb(erro);
    }
  }

  destroy(sid, cb = () => {}) {
    try {
      this.stmtRemover.run(sid);
      return cb(null);
    } catch (erro) {
      return cb(erro);
    }
  }

  touch(sid, sessao, cb = () => {}) {
    try {
      this.stmtTouch.run(this._calcularExpiracao(sessao), sid);
      return cb(null);
    } catch (erro) {
      return cb(erro);
    }
  }
}

module.exports = SqliteSessionStore;
