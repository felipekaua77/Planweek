# Changelog — Planweek

Todas as mudanças relevantes no sistema **Planweek** e na sua documentação (incluindo o **Guia de Usuário**) são registradas neste arquivo, seguindo o padrão [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

---

## [1.1.0] — 2026-12-02

### Adicionado
- **Gestão completa de contas e senhas (Segurança):**
  - Alteração da própria senha (`POST /api/auth/alterar-senha` + botão **Alterar Senha** no topo) com verificação da senha atual e registro em auditoria.
  - Edição e redefinição de senha de usuários pelo Administrador na aba **Usuários e Perfis** com flag `precisa_trocar_senha` (exige troca obrigatória no próximo login, inclusive no primeiro boot em produção sem `ADMIN_SENHA_INICIAL`).
  - Criação e vínculo do perfil **Profissional** diretamente pela interface web (com acesso somente à própria agenda e sigilo clínico).
- **Adequação prática à LGPD (Lei nº 13.709/2018):**
  - Separação entre **Observações administrativas** e **Observações clínicas sigilosas (`observacoes_clinicas`)**, ocultas da Recepção na API e na interface e editáveis apenas por Profissional/Administrador (`PATCH /api/pacientes/:id/observacoes-clinicas`) com auditoria.
  - Registro de **Consentimento LGPD** (`consentimento_lgpd` / `consentimento_lgpd_em`) e modal **Termo de Privacidade LGPD**.
  - Direitos do titular (Art. 18): **Exportação JSON de dados pessoais e agendamentos** (`GET /api/pacientes/:id/exportar-lgpd`) e **Anonimização irreversível** exclusiva do Administrador (`POST /api/pacientes/:id/anonimizar`), preservando integridade histórica (`RN-05`).
  - Suíte `tests/contasLgpd.test.js` (agora **5 suítes / 40 testes aprovados**).
- **Guia de Usuário v1.0** (`docs/Guia_de_Usuario_Planweek.pdf` e `docs/Guia_de_Usuario_Planweek.docx`), organizado por objetivo e separado por perfis (*Todos os Perfis*, *Recepção*, *Administrador* e *Profissional*), com capturas reais anotadas com chamadas numeradas, dados 100% fictícios e seção *Problemas comuns*.
- Arquivo `CHANGELOG.md` para rastrear versões do sistema e da documentação.

### Alterado
- **`README.md`** reestruturado conforme o modelo da Unidade 7: descrição clara do propósito e público-alvo, requisitos com versões mínimas, passo a passo de instalação na ordem correta, tabela de variáveis de ambiente, verificação de funcionamento e contas de teste sem senhas expostas em texto puro.

---

## [1.0.0] — 2026-11-30

### Adicionado
- Suporte completo à publicação em nuvem (Netlify Serverless Functions + Turso SQLite Cloud) com fallback seguro e token de sessão assinado via `HMAC-SHA256`.
- Botão **Mostrar / Ocultar** senha na tela de login (`public/index.html`).
- Suíte de testes unitários e de segurança com Jest e Supertest (**4 suítes / 35 testes aprovados**).
- Proteções de segurança: hash de senhas `scrypt`, limitação de tentativas no login (`HTTP 429`), cabeçalhos `Content-Security-Policy` e validação CSRF.

### Corrigido
- Validação de antecedência mínima de cancelamento (24 horas / `1440` minutos) e bloqueio atômico de conflitos em séries recorrentes semanais.

---

## [0.2.0] — 2026-11-20

### Adicionado
- Motor completo de **Recorrência Semanal** (2 a 52 semanas) com pré-validação em tempo real (`POST /api/agendamentos/pre-validar`).
- Remarcação e cancelamento com escolha de escopo (*Apenas este* ou *Este e próximos da série*) e motivo obrigatório no cancelamento.
- Impressão limpa em folha A4 (`@media print`), Relatórios Operacionais com KPIs e Log de Auditoria automático.

---

## [0.1.0] — 2026-11-15

### Adicionado
- Estrutura inicial do projeto Planweek (Node.js, Express, SQLite `better-sqlite3`), especificação de requisitos (ERS), modelagem UML e protótipo navegável.
- Cadastros base de **Pacientes**, **Profissionais**, **Grade Semanal**, **Bloqueios de Agenda**, **Usuários/Perfis** e **Configurações da Clínica**.
