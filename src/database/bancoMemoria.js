/**
 * Motor relacional em memória 100% JavaScript puro (sem binários C++ / GLIBC)
 * compatível com a interface síncrona do better-sqlite3 usada pelos repositórios do Planweek.
 *
 * Ativado automaticamente como fallback em ambientes serverless (como AWS Lambda / Netlify Functions)
 * quando o binário nativo better_sqlite3.node encontra incompatibilidade de GLIBC entre build e runtime.
 */
class BancoMemoriaJS {
  constructor() {
    this.tabelas = {
      configuracao_clinica: [],
      profissional: [],
      usuario: [],
      disponibilidade_semanal: [],
      bloqueio_agenda: [],
      paciente: [],
      serie_recorrencia: [],
      agendamento: [],
      log_auditoria: [],
      sessao_http: [],
      meta_sync: [{ id: 1, versao: 0 }],
    };
    this.sequencias = {};
  }

  #proximoId(tabela) {
    const atual = this.sequencias[tabela] || 0;
    const linhas = this.tabelas[tabela] || [];
    const maxExistente = linhas.reduce((m, r) => (typeof r.id === 'number' && r.id > m ? r.id : m), 0);
    const novo = Math.max(atual, maxExistente) + 1;
    this.sequencias[tabela] = novo;
    return novo;
  }

  pragma() {
    return this;
  }

  exec(sqlTexto) {
    const comandos = String(sqlTexto || '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const cmd of comandos) {
      const mDel = cmd.match(/^DELETE\s+FROM\s+([a-z0-9_]+)$/i);
      if (mDel) {
        const tab = mDel[1].toLowerCase();
        if (tab === 'sqlite_sequence') {
          this.sequencias = {};
        } else if (this.tabelas[tab]) {
          this.tabelas[tab] = [];
        }
      }
    }
    return this;
  }

  transaction(fn) {
    return (...args) => fn(...args);
  }

  #enriquecerAgendamento(a) {
    if (!a) return undefined;
    const pac = this.tabelas.paciente.find((p) => Number(p.id) === Number(a.paciente_id));
    const prof = this.tabelas.profissional.find((p) => Number(p.id) === Number(a.profissional_id));
    return {
      ...a,
      paciente_nome: pac ? pac.nome_completo : null,
      profissional_nome: prof ? prof.nome : null,
      profissional_cor: prof ? prof.cor_agenda : null,
    };
  }

  prepare(sqlOriginal) {
    const sql = String(sqlOriginal || '').replace(/\s+/g, ' ').trim();
    const EhLeitura = /^SELECT\s+/i.test(sql);
    const db = this;

    function extrairParametros(args) {
      if (args.length === 1 && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])) {
        return { nomeados: args[0], posicionais: [] };
      }
      return { nomeados: {}, posicionais: args };
    }

    function executarSelect(args) {
      const { nomeados, posicionais } = extrairParametros(args);

      // 1. COUNT(*)
      const mCount = sql.match(/^SELECT COUNT\(\*\)\s+AS\s+total\s+FROM\s+([a-z0-9_]+)$/i);
      if (mCount) {
        const tab = mCount[1].toLowerCase();
        return [{ total: (db.tabelas[tab] || []).length }];
      }

      // 2. meta_sync
      if (/FROM meta_sync/i.test(sql)) {
        return [...(db.tabelas.meta_sync || [])];
      }

      // 3. sessao_http
      if (/FROM sessao_http WHERE sid = \?/i.test(sql)) {
        const sid = posicionais[0];
        const row = db.tabelas.sessao_http.find((s) => s.sid === sid);
        return row ? [{ sessao: row.sessao, expira_em: row.expira_em }] : [];
      }

      // 4. configuracao_clinica
      if (/FROM configuracao_clinica WHERE id = 1/i.test(sql)) {
        const row = db.tabelas.configuracao_clinica.find((c) => Number(c.id) === 1);
        return row ? [{ ...row }] : [];
      }

      // 5. usuario
      if (/FROM usuario WHERE id = \?/i.test(sql)) {
        const row = db.tabelas.usuario.find((u) => Number(u.id) === Number(posicionais[0]));
        return row ? [{ ...row }] : [];
      }
      if (/FROM usuario WHERE login = \?/i.test(sql)) {
        const login = String(posicionais[0] || '').toLowerCase();
        const row = db.tabelas.usuario.find((u) => String(u.login).toLowerCase() === login);
        return row ? [{ ...row }] : [];
      }
      if (/FROM usuario ORDER BY nome/i.test(sql)) {
        return [...db.tabelas.usuario].sort((a, b) => String(a.nome).localeCompare(String(b.nome)));
      }

      // 6. disponibilidade_semanal
      if (/FROM disponibilidade_semanal WHERE profissional_id = \?/i.test(sql)) {
        const profId = Number(posicionais[0]);
        return db.tabelas.disponibilidade_semanal
          .filter((d) => Number(d.profissional_id) === profId)
          .sort((a, b) => a.dia_semana - b.dia_semana || String(a.hora_inicio).localeCompare(String(b.hora_inicio)));
      }

      // 7. profissional
      if (/FROM profissional WHERE id = \?/i.test(sql)) {
        const row = db.tabelas.profissional.find((p) => Number(p.id) === Number(posicionais[0]));
        return row ? [{ ...row }] : [];
      }
      if (/FROM profissional/i.test(sql) && /ORDER BY nome/i.test(sql)) {
        const apenasAtivos = /WHERE ativo = 1/i.test(sql);
        return db.tabelas.profissional
          .filter((p) => (!apenasAtivos ? true : Number(p.ativo) === 1))
          .sort((a, b) => String(a.nome).localeCompare(String(b.nome)));
      }

      // 8. bloqueio_agenda
      if (/FROM bloqueio_agenda WHERE id = \?/i.test(sql)) {
        const row = db.tabelas.bloqueio_agenda.find((b) => Number(b.id) === Number(posicionais[0]));
        return row ? [{ ...row }] : [];
      }
      if (/FROM bloqueio_agenda WHERE profissional_id = \? AND data BETWEEN \? AND \?/i.test(sql)) {
        const [profId, ini, fim] = posicionais;
        return db.tabelas.bloqueio_agenda
          .filter((b) => Number(b.profissional_id) === Number(profId) && b.data >= ini && b.data <= fim)
          .sort((a, b) => String(a.data).localeCompare(String(b.data)) || String(a.hora_inicio).localeCompare(String(b.hora_inicio)));
      }

      // 9. paciente
      if (/FROM paciente WHERE id = \?/i.test(sql)) {
        const row = db.tabelas.paciente.find((p) => Number(p.id) === Number(posicionais[0]));
        return row ? [{ ...row }] : [];
      }
      if (/FROM paciente WHERE cpf = \?/i.test(sql)) {
        const row = db.tabelas.paciente.find((p) => p.cpf && p.cpf === posicionais[0]);
        return row ? [{ ...row }] : [];
      }
      if (/FROM paciente/i.test(sql) && /ORDER BY nome_busca/i.test(sql)) {
        const apenasAtivos = /ativo = 1/i.test(sql);
        const termoNome = nomeados.nome ? String(nomeados.nome).replace(/^%|%$/g, '').replace(/\\([%_\\])/g, '$1') : null;
        const termoDigitos = nomeados.digitos ? String(nomeados.digitos).replace(/^%|%$/g, '') : null;
        const temWildcardBruto = termoNome && /[%_]/.test(termoNome) && !/\\[%_]/.test(String(nomeados.nome));
        const limite = Number(nomeados.limite) || 20;

        return db.tabelas.paciente
          .filter((p) => {
            if (apenasAtivos && Number(p.ativo) !== 1) return false;
            if (!termoNome) return true;
            if (temWildcardBruto) return false;
            const bateNome = String(p.nome_busca || '').includes(termoNome);
            const bateDigitos =
              termoDigitos &&
              ((p.cpf && String(p.cpf).includes(termoDigitos)) ||
                (p.telefone && String(p.telefone).includes(termoDigitos)));
            return Boolean(bateNome || bateDigitos);
          })
          .sort((a, b) => String(a.nome_busca).localeCompare(String(b.nome_busca)))
          .slice(0, limite);
      }

      // 10. serie_recorrencia
      if (/FROM serie_recorrencia WHERE id = \?/i.test(sql)) {
        const row = db.tabelas.serie_recorrencia.find((s) => Number(s.id) === Number(posicionais[0]));
        return row ? [{ ...row }] : [];
      }

      // 11. agendamento (com JOIN paciente e profissional)
      if (/FROM agendamento a/i.test(sql)) {
        if (/WHERE a\.id = \?/i.test(sql)) {
          const row = db.tabelas.agendamento.find((a) => Number(a.id) === Number(posicionais[0]));
          return row ? [db.#enriquecerAgendamento(row)] : [];
        }
        if (/WHERE a\.profissional_id = \? AND a\.data = \? AND a\.status IN \('AGENDADO','CONFIRMADO'\)/i.test(sql)) {
          const [profId, data] = posicionais;
          return db.tabelas.agendamento
            .filter(
              (a) =>
                Number(a.profissional_id) === Number(profId) &&
                a.data === data &&
                (a.status === 'AGENDADO' || a.status === 'CONFIRMADO')
            )
            .sort((a, b) => String(a.hora_inicio).localeCompare(String(b.hora_inicio)))
            .map((a) => db.#enriquecerAgendamento(a));
        }
        if (/WHERE a\.serie_id = \? AND a\.data >= \?/i.test(sql)) {
          const [serieId, dataAPartir] = posicionais;
          return db.tabelas.agendamento
            .filter(
              (a) =>
                Number(a.serie_id) === Number(serieId) &&
                a.data >= dataAPartir &&
                (a.status === 'AGENDADO' || a.status === 'CONFIRMADO')
            )
            .sort((a, b) => String(a.data).localeCompare(String(b.data)) || String(a.hora_inicio).localeCompare(String(b.hora_inicio)))
            .map((a) => db.#enriquecerAgendamento(a));
        }
        if (/WHERE a\.data = \?/i.test(sql)) {
          let idx = 0;
          const data = posicionais[idx++];
          const filtraProf = /a\.profissional_id = \?/i.test(sql) ? Number(posicionais[idx++]) : null;
          const filtraPac = /a\.paciente_id = \?/i.test(sql) ? Number(posicionais[idx++]) : null;
          return db.tabelas.agendamento
            .filter((a) => {
              if (a.data !== data) return false;
              if (filtraProf && Number(a.profissional_id) !== filtraProf) return false;
              if (filtraPac && Number(a.paciente_id) !== filtraPac) return false;
              return true;
            })
            .sort((a, b) => String(a.hora_inicio).localeCompare(String(b.hora_inicio)))
            .map((a) => db.#enriquecerAgendamento(a));
        }
        if (/WHERE a\.data BETWEEN \? AND \?/i.test(sql)) {
          let idx = 0;
          const ini = posicionais[idx++];
          const fim = posicionais[idx++];
          const filtraProf = /a\.profissional_id = \?/i.test(sql) ? Number(posicionais[idx++]) : null;
          const filtraPac = /a\.paciente_id = \?/i.test(sql) ? Number(posicionais[idx++]) : null;
          const filtraStatus = /a\.status = \?/i.test(sql) ? posicionais[idx++] : null;
          return db.tabelas.agendamento
            .filter((a) => {
              if (a.data < ini || a.data > fim) return false;
              if (filtraProf && Number(a.profissional_id) !== filtraProf) return false;
              if (filtraPac && Number(a.paciente_id) !== filtraPac) return false;
              if (filtraStatus && a.status !== filtraStatus) return false;
              return true;
            })
            .sort((a, b) => String(a.data).localeCompare(String(b.data)) || String(a.hora_inicio).localeCompare(String(b.hora_inicio)))
            .map((a) => db.#enriquecerAgendamento(a));
        }
      }

      // 12. log_auditoria
      if (/FROM log_auditoria l/i.test(sql)) {
        let idx = 0;
        const temIni = /l\.data_hora >= \?/i.test(sql) ? posicionais[idx++] : null;
        const temFim = /l\.data_hora <= \?/i.test(sql) ? posicionais[idx++] : null;
        const temOp = /l\.operacao = \?/i.test(sql) ? posicionais[idx++] : null;
        const temAg = /l\.agendamento_id = \?/i.test(sql) ? Number(posicionais[idx++]) : null;
        const limite = Number(posicionais[idx]) || 200;

        return db.tabelas.log_auditoria
          .filter((l) => {
            if (temIni && l.data_hora < temIni) return false;
            if (temFim && l.data_hora > temFim) return false;
            if (temOp && l.operacao !== temOp) return false;
            if (temAg && Number(l.agendamento_id) !== temAg) return false;
            return true;
          })
          .map((l) => {
            const usr = db.tabelas.usuario.find((u) => Number(u.id) === Number(l.usuario_id));
            return { ...l, usuario_nome: usr ? usr.nome : null };
          })
          .sort((a, b) => String(b.data_hora).localeCompare(String(a.data_hora)) || b.id - a.id)
          .slice(0, limite);
      }

      // 13. PRAGMA table_info(<tabela>) (compatibilidade com rotinas de migração)
      const mPragma = sql.match(/^PRAGMA\s+table_info\(([a-z0-9_]+)\)$/i);
      if (mPragma) {
        const colunasPadrao = {
          usuario: ['id', 'nome', 'login', 'senha_hash', 'perfil', 'profissional_id', 'ativo', 'precisa_trocar_senha'],
          paciente: [
            'id',
            'nome_completo',
            'nome_busca',
            'cpf',
            'data_nascimento',
            'telefone',
            'email',
            'observacoes',
            'observacoes_clinicas',
            'consentimento_lgpd',
            'consentimento_lgpd_em',
            'anonimizado_em',
            'ativo',
          ],
        };
        const tab = mPragma[1].toLowerCase();
        return (colunasPadrao[tab] || []).map((name) => ({ name }));
      }

      // 14. SELECT * FROM <tabela> genérico (usado pelo TursoSync)
      const mAll = sql.match(/^SELECT \* FROM ([a-z0-9_]+)$/i);
      if (mAll) {
        const tab = mAll[1].toLowerCase();
        return [...(db.tabelas[tab] || [])];
      }

      return [];
    }

    function executarEscrita(args) {
      const { nomeados, posicionais } = extrairParametros(args);

      // 1. DELETE FROM <tabela> genérico
      const mDelAll = sql.match(/^DELETE FROM ([a-z0-9_]+)$/i);
      if (mDelAll) {
        const tab = mDelAll[1].toLowerCase();
        const antes = (db.tabelas[tab] || []).length;
        db.tabelas[tab] = [];
        return { changes: antes, lastInsertRowid: 0 };
      }

      // 2. sessao_http
      if (/INSERT INTO sessao_http/i.test(sql)) {
        const [sid, sessao, expira_em] = posicionais;
        const idx = db.tabelas.sessao_http.findIndex((s) => s.sid === sid);
        if (idx >= 0) db.tabelas.sessao_http[idx] = { sid, sessao, expira_em };
        else db.tabelas.sessao_http.push({ sid, sessao, expira_em });
        return { changes: 1, lastInsertRowid: 0 };
      }
      if (/DELETE FROM sessao_http WHERE sid = \?/i.test(sql)) {
        const sid = posicionais[0];
        const antes = db.tabelas.sessao_http.length;
        db.tabelas.sessao_http = db.tabelas.sessao_http.filter((s) => s.sid !== sid);
        return { changes: antes - db.tabelas.sessao_http.length, lastInsertRowid: 0 };
      }
      if (/DELETE FROM sessao_http WHERE expira_em <= \?/i.test(sql)) {
        const limite = Number(posicionais[0]);
        const antes = db.tabelas.sessao_http.length;
        db.tabelas.sessao_http = db.tabelas.sessao_http.filter((s) => Number(s.expira_em) > limite);
        return { changes: antes - db.tabelas.sessao_http.length, lastInsertRowid: 0 };
      }
      if (/UPDATE sessao_http SET expira_em = \? WHERE sid = \?/i.test(sql)) {
        const [expira_em, sid] = posicionais;
        const row = db.tabelas.sessao_http.find((s) => s.sid === sid);
        if (row) row.expira_em = expira_em;
        return { changes: row ? 1 : 0, lastInsertRowid: 0 };
      }

      // 3. configuracao_clinica
      if (/INSERT INTO configuracao_clinica/i.test(sql) && nomeados.nome !== undefined) {
        const registro = {
          id: 1,
          nome_clinica: nomeados.nome,
          dias_funcionamento: nomeados.dias,
          hora_abertura: nomeados.abertura,
          hora_fechamento: nomeados.fechamento,
          duracao_padrao_min: nomeados.duracao,
          tempo_sessao_min: nomeados.sessao,
        };
        db.tabelas.configuracao_clinica = [registro];
        return { changes: 1, lastInsertRowid: 1 };
      }

      // 4. usuario
      if (/INSERT INTO usuario/i.test(sql) && nomeados.login !== undefined) {
        const id = db.#proximoId('usuario');
        db.tabelas.usuario.push({
          id,
          profissional_id: null,
          ativo: 1,
          precisa_trocar_senha: 0,
          ...nomeados,
        });
        return { changes: 1, lastInsertRowid: id };
      }
      if (/UPDATE usuario SET/i.test(sql)) {
        const idx = db.tabelas.usuario.findIndex((u) => Number(u.id) === Number(nomeados.id));
        if (idx >= 0) db.tabelas.usuario[idx] = { ...db.tabelas.usuario[idx], ...nomeados };
        return { changes: idx >= 0 ? 1 : 0, lastInsertRowid: nomeados.id };
      }

      // 5. profissional & disponibilidade_semanal
      if (/INSERT INTO profissional/i.test(sql) && nomeados.nome !== undefined) {
        const id = db.#proximoId('profissional');
        db.tabelas.profissional.push({ id, ...nomeados });
        return { changes: 1, lastInsertRowid: id };
      }
      if (/UPDATE profissional SET/i.test(sql)) {
        const idx = db.tabelas.profissional.findIndex((p) => Number(p.id) === Number(nomeados.id));
        if (idx >= 0) db.tabelas.profissional[idx] = { ...db.tabelas.profissional[idx], ...nomeados };
        return { changes: idx >= 0 ? 1 : 0, lastInsertRowid: nomeados.id };
      }
      if (/DELETE FROM disponibilidade_semanal WHERE profissional_id = \?/i.test(sql)) {
        const profId = Number(posicionais[0]);
        db.tabelas.disponibilidade_semanal = db.tabelas.disponibilidade_semanal.filter(
          (d) => Number(d.profissional_id) !== profId
        );
        return { changes: 1, lastInsertRowid: 0 };
      }
      if (/INSERT INTO disponibilidade_semanal \(profissional_id, dia_semana, hora_inicio, hora_fim\)/i.test(sql)) {
        const [profissional_id, dia_semana, hora_inicio, hora_fim] = posicionais;
        const id = db.#proximoId('disponibilidade_semanal');
        db.tabelas.disponibilidade_semanal.push({ id, profissional_id, dia_semana, hora_inicio, hora_fim });
        return { changes: 1, lastInsertRowid: id };
      }

      // 6. bloqueio_agenda
      if (/INSERT INTO bloqueio_agenda \(profissional_id, data, hora_inicio, hora_fim, motivo\)/i.test(sql)) {
        const [profissional_id, data, hora_inicio, hora_fim, motivo] = posicionais;
        const id = db.#proximoId('bloqueio_agenda');
        db.tabelas.bloqueio_agenda.push({ id, profissional_id, data, hora_inicio, hora_fim, motivo });
        return { changes: 1, lastInsertRowid: id };
      }
      if (/DELETE FROM bloqueio_agenda WHERE id = \?/i.test(sql)) {
        const id = Number(posicionais[0]);
        const antes = db.tabelas.bloqueio_agenda.length;
        db.tabelas.bloqueio_agenda = db.tabelas.bloqueio_agenda.filter((b) => Number(b.id) !== id);
        return { changes: antes - db.tabelas.bloqueio_agenda.length, lastInsertRowid: 0 };
      }

      // 7. paciente
      if (/INSERT INTO paciente/i.test(sql) && nomeados.nome_completo !== undefined) {
        const id = db.#proximoId('paciente');
        db.tabelas.paciente.push({
          id,
          cpf: null,
          data_nascimento: null,
          email: null,
          observacoes: null,
          observacoes_clinicas: null,
          consentimento_lgpd: 0,
          consentimento_lgpd_em: null,
          anonimizado_em: null,
          ativo: 1,
          ...nomeados,
        });
        return { changes: 1, lastInsertRowid: id };
      }
      if (/UPDATE paciente SET/i.test(sql)) {
        const idx = db.tabelas.paciente.findIndex((p) => Number(p.id) === Number(nomeados.id));
        if (idx >= 0) db.tabelas.paciente[idx] = { ...db.tabelas.paciente[idx], ...nomeados };
        return { changes: idx >= 0 ? 1 : 0, lastInsertRowid: nomeados.id };
      }

      // 8. serie_recorrencia
      if (/INSERT INTO serie_recorrencia/i.test(sql) && posicionais.length === 9) {
        const [
          paciente_id,
          profissional_id,
          dia_semana,
          hora_inicio,
          hora_fim,
          data_inicio,
          data_fim,
          quantidade_semanas,
          ativa,
        ] = posicionais;
        const id = db.#proximoId('serie_recorrencia');
        db.tabelas.serie_recorrencia.push({
          id,
          paciente_id,
          profissional_id,
          dia_semana,
          hora_inicio,
          hora_fim,
          data_inicio,
          data_fim,
          quantidade_semanas,
          ativa,
        });
        return { changes: 1, lastInsertRowid: id };
      }
      if (/UPDATE serie_recorrencia SET ativa = \? WHERE id = \?/i.test(sql)) {
        const [ativa, id] = posicionais;
        const row = db.tabelas.serie_recorrencia.find((s) => Number(s.id) === Number(id));
        if (row) row.ativa = ativa;
        return { changes: row ? 1 : 0, lastInsertRowid: 0 };
      }

      // 9. agendamento
      if (/INSERT INTO agendamento/i.test(sql) && nomeados.paciente_id !== undefined) {
        const id = db.#proximoId('agendamento');
        db.tabelas.agendamento.push({ id, ...nomeados });
        return { changes: 1, lastInsertRowid: id };
      }
      if (/UPDATE agendamento SET/i.test(sql)) {
        const idx = db.tabelas.agendamento.findIndex((a) => Number(a.id) === Number(nomeados.id));
        if (idx >= 0) db.tabelas.agendamento[idx] = { ...db.tabelas.agendamento[idx], ...nomeados };
        return { changes: idx >= 0 ? 1 : 0, lastInsertRowid: nomeados.id };
      }

      // 10. log_auditoria
      if (/INSERT INTO log_auditoria \(usuario_id, agendamento_id, operacao, data_hora, detalhes\)/i.test(sql)) {
        const [usuario_id, agendamento_id, operacao, data_hora, detalhes] = posicionais;
        const id = db.#proximoId('log_auditoria');
        db.tabelas.log_auditoria.push({ id, usuario_id, agendamento_id, operacao, data_hora, detalhes });
        return { changes: 1, lastInsertRowid: id };
      }

      // 11. INSERT genérico por colunas posicionais (usado pelo TursoSync.puxarDoTurso)
      const mInsGen = sql.match(/^INSERT INTO ([a-z0-9_]+)\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)$/i);
      if (mInsGen) {
        const tab = mInsGen[1].toLowerCase();
        const cols = mInsGen[2].split(',').map((c) => c.trim());
        const obj = {};
        cols.forEach((col, i) => {
          obj[col] = posicionais[i];
        });
        if (!db.tabelas[tab]) db.tabelas[tab] = [];
        db.tabelas[tab].push(obj);
        if (typeof obj.id === 'number') {
          db.sequencias[tab] = Math.max(db.sequencias[tab] || 0, obj.id);
        }
        return { changes: 1, lastInsertRowid: obj.id || 0 };
      }

      return { changes: 0, lastInsertRowid: 0 };
    }

    return {
      reader: EhLeitura,
      get(...args) {
        return executarSelect(args)[0];
      },
      all(...args) {
        return executarSelect(args);
      },
      run(...args) {
        return executarEscrita(args);
      },
    };
  }
}

module.exports = BancoMemoriaJS;
