-- =============================================================================
-- Planweek — Esquema relacional (T01 / RNF-RES-06)
-- Datas em 'AAAA-MM-DD' e horários em 'HH:MM' (24h) para evitar problemas de fuso.
-- =============================================================================
PRAGMA foreign_keys = ON;

-- RF-CFG-01: parâmetros da clínica (linha única, id = 1)
CREATE TABLE IF NOT EXISTS configuracao_clinica (
  id                  INTEGER PRIMARY KEY CHECK (id = 1),
  nome_clinica        TEXT    NOT NULL,
  dias_funcionamento  TEXT    NOT NULL,              -- ex.: "1,2,3,4,5,6" (0 = domingo)
  hora_abertura       TEXT    NOT NULL,
  hora_fechamento     TEXT    NOT NULL,
  duracao_padrao_min  INTEGER NOT NULL DEFAULT 30,   -- RN-02
  tempo_sessao_min    INTEGER NOT NULL DEFAULT 30    -- RF-AUT-02
);

-- RF-PRO-01
CREATE TABLE IF NOT EXISTS profissional (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  nome               TEXT    NOT NULL,
  especialidade      TEXT    NOT NULL,
  registro_conselho  TEXT,
  telefone           TEXT,
  cor_agenda         TEXT    NOT NULL DEFAULT '#2563EB',
  ativo              INTEGER NOT NULL DEFAULT 1
);

-- RF-AUT-03: usuário com perfil obrigatório; vínculo opcional (0..1) com profissional
CREATE TABLE IF NOT EXISTS usuario (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  nome                 TEXT    NOT NULL,
  login                TEXT    NOT NULL UNIQUE,
  senha_hash           TEXT    NOT NULL,
  perfil               TEXT    NOT NULL CHECK (perfil IN ('ADMINISTRADOR','RECEPCAO','PROFISSIONAL')),
  profissional_id      INTEGER REFERENCES profissional(id),
  ativo                INTEGER NOT NULL DEFAULT 1,
  precisa_trocar_senha INTEGER NOT NULL DEFAULT 0
);

-- RF-PRO-02: grade semanal (composição com profissional)
CREATE TABLE IF NOT EXISTS disponibilidade_semanal (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  profissional_id INTEGER NOT NULL REFERENCES profissional(id) ON DELETE CASCADE,
  dia_semana      INTEGER NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
  hora_inicio     TEXT    NOT NULL,
  hora_fim        TEXT    NOT NULL
);

-- RF-PRO-03: bloqueios pontuais (férias, reuniões, feriados)
CREATE TABLE IF NOT EXISTS bloqueio_agenda (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  profissional_id INTEGER NOT NULL REFERENCES profissional(id) ON DELETE CASCADE,
  data            TEXT    NOT NULL,
  hora_inicio     TEXT    NOT NULL,
  hora_fim        TEXT    NOT NULL,
  motivo          TEXT    NOT NULL
);

-- RF-PAC-01 (índice no nome para busca < 3 s — RNF-US-02 / RK-04) + conformidade LGPD
CREATE TABLE IF NOT EXISTS paciente (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  nome_completo         TEXT    NOT NULL,
  nome_busca            TEXT    NOT NULL DEFAULT '',     -- nome sem acentos/minúsculo
  cpf                   TEXT    UNIQUE,
  data_nascimento       TEXT,
  telefone              TEXT    NOT NULL,
  email                 TEXT,
  observacoes           TEXT,                            -- observações administrativas (recepção/agenda)
  observacoes_clinicas  TEXT,                            -- observações clínicas sigilosas (LGPD — saúde)
  consentimento_lgpd    INTEGER NOT NULL DEFAULT 0,      -- registro de ciência/consentimento do titular
  consentimento_lgpd_em TEXT,
  anonimizado_em        TEXT,                            -- preenchido após anonimização LGPD (Art. 18)
  ativo                 INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_paciente_nome ON paciente (nome_busca);

-- RF-AGE-02: série de recorrência semanal
CREATE TABLE IF NOT EXISTS serie_recorrencia (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  paciente_id        INTEGER NOT NULL REFERENCES paciente(id),
  profissional_id    INTEGER NOT NULL REFERENCES profissional(id),
  dia_semana         INTEGER NOT NULL,
  hora_inicio        TEXT    NOT NULL,
  hora_fim           TEXT    NOT NULL,
  data_inicio        TEXT    NOT NULL,
  data_fim           TEXT    NOT NULL,
  quantidade_semanas INTEGER NOT NULL,
  ativa              INTEGER NOT NULL DEFAULT 1
);

-- RF-AGE-01 / RF-AGE-06
CREATE TABLE IF NOT EXISTS agendamento (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  paciente_id          INTEGER NOT NULL REFERENCES paciente(id),
  profissional_id      INTEGER NOT NULL REFERENCES profissional(id),
  serie_id             INTEGER REFERENCES serie_recorrencia(id),   -- NULL = avulso
  data                 TEXT    NOT NULL,
  hora_inicio          TEXT    NOT NULL,
  hora_fim             TEXT    NOT NULL,
  status               TEXT    NOT NULL DEFAULT 'AGENDADO'
                       CHECK (status IN ('AGENDADO','CONFIRMADO','REALIZADO','FALTA_PACIENTE','CANCELADO')),
  motivo_cancelamento  TEXT,
  criado_em            TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agendamento_prof_data ON agendamento (profissional_id, data);
CREATE INDEX IF NOT EXISTS idx_agendamento_pac_data  ON agendamento (paciente_id, data);

-- RN-01 / RK-03: barreira final no banco contra reserva duplicada do mesmo profissional
-- (índice único parcial: só vale para agendamentos ativos).
CREATE UNIQUE INDEX IF NOT EXISTS uq_agendamento_ativo
  ON agendamento (profissional_id, data, hora_inicio)
  WHERE status IN ('AGENDADO','CONFIRMADO');

-- RF-CFG-02 / RNF-SEG-01
CREATE TABLE IF NOT EXISTS log_auditoria (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id      INTEGER REFERENCES usuario(id),
  agendamento_id  INTEGER REFERENCES agendamento(id),
  operacao        TEXT    NOT NULL,
  data_hora       TEXT    NOT NULL,
  detalhes        TEXT
);
CREATE INDEX IF NOT EXISTS idx_log_data ON log_auditoria (data_hora);

-- RNF-SEG-02: armazenamento persistente de sessões HTTP (evita MemoryStore em produção)
CREATE TABLE IF NOT EXISTS sessao_http (
  sid        TEXT    PRIMARY KEY,
  sessao     TEXT    NOT NULL,
  expira_em  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessao_expira ON sessao_http (expira_em);
