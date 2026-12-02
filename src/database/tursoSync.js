const fs = require('fs');
const path = require('path');

/**
 * Ordem das tabelas respeitando integridade referencial (chaves estrangeiras):
 * Pais primeiro na inserção; filhos primeiro na limpeza.
 */
const TABELAS_SINCRONIZADAS = Object.freeze([
  'configuracao_clinica',
  'profissional',
  'usuario',
  'disponibilidade_semanal',
  'bloqueio_agenda',
  'paciente',
  'serie_recorrencia',
  'agendamento',
  'log_auditoria',
  'sessao_http',
]);

/** Converte URL libsql:// para https:// compatível com a API HTTP v2 do Turso. */
function normalizarUrlTurso(url) {
  if (!url || typeof url !== 'string') return '';
  return url
    .trim()
    .replace(/^libsql:\/\//i, 'https://')
    .replace(/\/+$/, '');
}

/** Codifica um valor JS para o formato Hrana v2 do Turso (/v2/pipeline). */
function codificarArgTurso(valor) {
  if (valor === null || valor === undefined) return { type: 'null' };
  if (typeof valor === 'boolean') return { type: 'integer', value: valor ? '1' : '0' };
  if (typeof valor === 'number') {
    if (Number.isInteger(valor)) return { type: 'integer', value: String(valor) };
    return { type: 'float', value: valor };
  }
  return { type: 'text', value: String(valor) };
}

/** Decodifica uma célula retornada pela API Hrana v2 do Turso. */
function decodificarCelulaTurso(celula) {
  if (!celula || celula.type === 'null') return null;
  if (celula.type === 'integer' || celula.type === 'float') return Number(celula.value);
  return String(celula.value ?? '');
}

/** Divide um script SQL em instruções individuais ignorando comentários. */
function extrairStatementsSql(sqlTexto) {
  const semComentarios = sqlTexto
    .split(/\r?\n/)
    .map((linha) => linha.replace(/--.*$/, '').trim())
    .join('\n');
  return semComentarios
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/^PRAGMA\s+/i.test(s));
}

/**
 * Sincronizador entre o banco SQLite local (better-sqlite3) e o banco SQLite em nuvem Turso (libSQL).
 * Permite rodar o Planweek em funções serverless (Netlify Functions) mantendo toda a arquitetura
 * síncrona dos repositórios e serviços, com persistência permanente na nuvem via HTTPS.
 */
class TursoSync {
  constructor({
    db,
    url = process.env.TURSO_DATABASE_URL,
    authToken = process.env.TURSO_AUTH_TOKEN,
    fetchImpl = global.fetch,
    ttlCacheLeituraMs = 1500,
    relogio = () => Date.now(),
  } = {}) {
    this.db = db;
    this.urlBase = normalizarUrlTurso(url);
    this.authToken = typeof authToken === 'string' ? authToken.trim() : '';
    this.fetchImpl = fetchImpl;
    this.ttlCacheLeituraMs = ttlCacheLeituraMs;
    this.relogio = relogio;
    this.inicializado = false;
    this.versaoLocal = 0;
    this.ultimaVerificacaoMs = 0;
  }

  estaAtivo() {
    return Boolean(this.urlBase && this.authToken && typeof this.fetchImpl === 'function');
  }

  /** Executa uma lista de statements SQL em um único round-trip HTTP no endpoint /v2/pipeline do Turso. */
  async executarPipeline(statements) {
    const requests = statements.map((item) => {
      const sql = typeof item === 'string' ? item : item.sql;
      const args = Array.isArray(item.args) ? item.args.map(codificarArgTurso) : [];
      return { type: 'execute', stmt: { sql, args } };
    });
    requests.push({ type: 'close' });

    const resposta = await this.fetchImpl(`${this.urlBase}/v2/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    });

    if (!resposta.ok) {
      const textoErro = await resposta.text().catch(() => '');
      throw new Error(`[TursoSync] Falha HTTP ${resposta.status} ao comunicar com Turso: ${textoErro}`);
    }

    const corpo = await resposta.json();
    const resultados = [];
    for (const res of corpo.results || []) {
      if (res.type === 'error') {
        throw new Error(`[TursoSync] Erro SQL no Turso: ${res.error && res.error.message}`);
      }
      if (res.response && res.response.type === 'execute') {
        const { cols = [], rows = [] } = res.response.result || {};
        const objetos = rows.map((linha) => {
          const obj = {};
          cols.forEach((col, i) => {
            obj[col.name] = decodificarCelulaTurso(linha[i]);
          });
          return obj;
        });
        resultados.push(objetos);
      }
    }
    return resultados;
  }

  /** Garante colunas aditivas em bancos Turso criados em versões anteriores. */
  async #garantirColunasRemotas() {
    const migracoes = [
      ['usuario', 'precisa_trocar_senha', 'INTEGER NOT NULL DEFAULT 0'],
      ['paciente', 'observacoes_clinicas', 'TEXT'],
      ['paciente', 'consentimento_lgpd', 'INTEGER NOT NULL DEFAULT 0'],
      ['paciente', 'consentimento_lgpd_em', 'TEXT'],
      ['paciente', 'anonimizado_em', 'TEXT'],
    ];
    try {
      const [colsUsuario, colsPaciente] = await this.executarPipeline([
        { sql: 'PRAGMA table_info(usuario)' },
        { sql: 'PRAGMA table_info(paciente)' },
      ]);
      const existentes = {
        usuario: new Set((colsUsuario || []).map((c) => c.name)),
        paciente: new Set((colsPaciente || []).map((c) => c.name)),
      };
      const alters = migracoes
        .filter(([tab, col]) => !existentes[tab].has(col))
        .map(([tab, col, def]) => `ALTER TABLE ${tab} ADD COLUMN ${col} ${def}`);
      if (alters.length > 0) {
        await this.executarPipeline(alters);
      }
    } catch (_) {
      // Ignora em bancos remotos que já foram criados com o schema novo ou mocks de teste.
    }
  }

  /** Garante que o esquema exista no Turso e hidrata o banco SQLite local. */
  async inicializar(aoCriarBancoVazio = null) {
    if (!this.estaAtivo() || this.inicializado) return;

    const schemaPath = path.join(__dirname, 'schema.sql');
    const statementsSchema = extrairStatementsSql(fs.readFileSync(schemaPath, 'utf8'));
    statementsSchema.push(
      'CREATE TABLE IF NOT EXISTS meta_sync (id INTEGER PRIMARY KEY CHECK (id = 1), versao INTEGER NOT NULL)'
    );
    statementsSchema.push('INSERT OR IGNORE INTO meta_sync (id, versao) VALUES (1, 0)');

    await this.executarPipeline(statementsSchema);
    await this.#garantirColunasRemotas();
    await this.puxarDoTurso();

    const totalUsuarios = this.db.prepare('SELECT COUNT(*) AS total FROM usuario').get().total;
    if (totalUsuarios === 0 && typeof aoCriarBancoVazio === 'function') {
      aoCriarBancoVazio();
      await this.enviarParaTurso(TABELAS_SINCRONIZADAS);
    }

    this.inicializado = true;
  }

  /** Baixa todas as tabelas do Turso em um único pipeline HTTP e popula o SQLite local. */
  async puxarDoTurso() {
    if (!this.estaAtivo()) return false;

    const consultas = [
      { sql: 'SELECT versao FROM meta_sync WHERE id = 1' },
      ...TABELAS_SINCRONIZADAS.map((tabela) => ({ sql: `SELECT * FROM ${tabela}` })),
    ];
    const resultados = await this.executarPipeline(consultas);
    const linhaVersao = resultados[0] && resultados[0][0];
    const versaoRemota = linhaVersao ? Number(linhaVersao.versao) : 0;

    this.db.pragma('foreign_keys = OFF');
    try {
      const aplicar = this.db.transaction(() => {
        for (let i = TABELAS_SINCRONIZADAS.length - 1; i >= 0; i -= 1) {
          this.db.prepare(`DELETE FROM ${TABELAS_SINCRONIZADAS[i]}`).run();
        }
        for (let i = 0; i < TABELAS_SINCRONIZADAS.length; i += 1) {
          const tabela = TABELAS_SINCRONIZADAS[i];
          const linhas = resultados[i + 1] || [];
          if (linhas.length === 0) continue;
          const colunas = Object.keys(linhas[0]);
          const placeholders = colunas.map(() => '?').join(', ');
          const stmt = this.db.prepare(
            `INSERT INTO ${tabela} (${colunas.join(', ')}) VALUES (${placeholders})`
          );
          for (const linha of linhas) {
            stmt.run(...colunas.map((c) => linha[c]));
          }
        }
      });
      aplicar();
    } finally {
      this.db.pragma('foreign_keys = ON');
    }

    this.versaoLocal = versaoRemota;
    this.ultimaVerificacaoMs = this.relogio();
    return true;
  }

  /** Verifica se a versão remota no Turso mudou e atualiza o banco local se necessário. */
  async sincronizarAntesDaRequisicao(metodoHttp = 'GET') {
    if (!this.estaAtivo()) return;
    const agora = this.relogio();
    const ehLeitura = metodoHttp === 'GET' || metodoHttp === 'HEAD' || metodoHttp === 'OPTIONS';
    if (ehLeitura && agora - this.ultimaVerificacaoMs < this.ttlCacheLeituraMs && this.versaoLocal > 0) {
      return;
    }

    const [linhas] = await this.executarPipeline([{ sql: 'SELECT versao FROM meta_sync WHERE id = 1' }]);
    const versaoRemota = linhas && linhas[0] ? Number(linhas[0].versao) : 0;
    this.ultimaVerificacaoMs = agora;

    if (versaoRemota !== this.versaoLocal || this.versaoLocal === 0) {
      await this.puxarDoTurso();
    }
  }

  /** Envia o estado atual das tabelas especificadas do SQLite local para o Turso em lote atômico. */
  async enviarParaTurso(tabelas = TABELAS_SINCRONIZADAS) {
    if (!this.estaAtivo()) return false;
    const listaTabelas = tabelas.filter((t) => TABELAS_SINCRONIZADAS.includes(t));
    if (listaTabelas.length === 0) return false;

    const novaVersao = this.relogio();
    const statements = [{ sql: 'PRAGMA foreign_keys = OFF' }];

    for (let i = listaTabelas.length - 1; i >= 0; i -= 1) {
      statements.push({ sql: `DELETE FROM ${listaTabelas[i]}` });
    }

    for (const tabela of listaTabelas) {
      const linhas = this.db.prepare(`SELECT * FROM ${tabela}`).all();
      for (const linha of linhas) {
        const colunas = Object.keys(linha);
        const placeholders = colunas.map(() => '?').join(', ');
        statements.push({
          sql: `INSERT INTO ${tabela} (${colunas.join(', ')}) VALUES (${placeholders})`,
          args: colunas.map((c) => linha[c]),
        });
      }
    }

    statements.push({
      sql: 'UPDATE meta_sync SET versao = ? WHERE id = 1',
      args: [novaVersao],
    });
    statements.push({ sql: 'PRAGMA foreign_keys = ON' });

    await this.executarPipeline(statements);
    this.versaoLocal = novaVersao;
    this.ultimaVerificacaoMs = novaVersao;
    return true;
  }
}

module.exports = {
  TursoSync,
  TABELAS_SINCRONIZADAS,
  normalizarUrlTurso,
  codificarArgTurso,
  decodificarCelulaTurso,
};
