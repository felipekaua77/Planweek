# Planweek — Sistema de Agendamento Semanal para Clínicas

Aplicação web desenvolvida na disciplina de **Projeto Integrador II** (Curso Técnico em Informática para Internet — **IFCE Campus Limoeiro do Norte**).

- **Equipe:** Ângela, Felipe e Luana
- **Stack:** Node.js 18+, Express, Express-Session, SQLite (`better-sqlite3`), HTML5/CSS3/JS Responsivo e Jest/Supertest.

---

## 1. Requisitos Implementados (Rastreabilidade com a ERS — Unidade 1)

| Módulo | Código | Funcionalidade Implementada |
| :--- | :--- | :--- |
| **Autenticação e Perfis** | `RF-AUT-01` a `04`, `RNF-SEG-01/02` | Login com hash `scrypt`, expiração de sessão por inatividade, bloqueio imediato de inativos e RBAC *deny-by-default* (`ADMINISTRADOR`, `RECEPCAO`, `PROFISSIONAL`). |
| **Configuração da Clínica** | `RF-CFG-01`, `RN-02`, `RNF-SUP-03` | Parametrização de dias úteis, horário de abertura/fechamento e duração padrão de **30 minutos** dos blocos de atendimento sem alterar código-fonte. |
| **Pacientes** | `RF-PAC-01` a `04`, `RNF-US-02` | Cadastro com validação de CPF e telefone, inativação lógica (`RN-05`) e busca rápida indexada por nome/CPF em menos de 3 segundos. |
| **Profissionais e Grades** | `RF-PRO-01` a `03`, `RN-03` | Cadastro com cor identificadora na agenda, grade semanal por dia da semana e bloqueios pontuais de agenda. |
| **Agendamento e Recorrência** | `RF-AGE-01` a `06`, `RN-01`, `RN-04` | Agendamento avulso e **recorrência semanal** (2 a 52 semanas), motor de validação de conflitos e remarcação/cancelamento com escopo *"Apenas este"* ou *"Este e próximos"*. |
| **Agenda, Impressão e Auditoria** | `RF-VIS-01` a `04`, `RF-CFG-02` | Visão Diária e Semanal (formato 24h e `dd/mm/aaaa`), impressão limpa em folha A4 (`@media print`), relatórios operacionais e log de auditoria automático. |

---

## 2. Como Executar o Sistema

```bash
# 1. Instalar dependências
npm install

# 2. Popular (ou resetar) o banco SQLite com dados de demonstração na semana atual
npm run seed:reset

# 3. Inspecionar as tabelas e registros do banco SQLite no terminal (para demonstração em aula)
npm run db:status

# 4. Iniciar o servidor HTTP (http://localhost:3000)
npm start
```

### Credenciais de Demonstração (criadas pelo `npm run seed:reset`)
- **Administrador:** `admin` (ou `administrador`) / Senha: `8PGUcJmGV0uZ@9A`
- **Recepção:** `recepcao` (ou `recep`) / Senha: `K1uLcI8xxnW1#4R`

---

## 3. Como Executar os Testes Unitários (Unidade 5)

```bash
# Executa a suíte de testes unitários com Jest
npm test

# Executa com relatório de cobertura
npm run test:cobertura
```

---

## 4. Como Hospedar na Web (Netlify + Banco em Nuvem Turso SQLite)

O projeto já está configurado com [`netlify.toml`](netlify.toml) e a Serverless Function [`netlify/functions/api.js`](netlify/functions/api.js), além do sincronizador [`src/database/tursoSync.js`](src/database/tursoSync.js) para persistência em nuvem via **Turso (libSQL / SQLite Cloud)**.

### Passo 1 — Criar o banco SQLite gratuito no Turso
1. Acesse [https://turso.tech](https://turso.tech) (plano gratuito, sem cartão) ou use a CLI do Turso:
   ```bash
   turso db create planweek
   turso db show planweek --url
   turso db tokens create planweek
   ```
2. Copie a **URL do banco** (ex.: `libsql://planweek-seu-usuario.turso.io`) e o **Token** gerado.

### Passo 2 — Publicar no Netlify
1. No painel do **Netlify**, clique em **Add new site → Import an existing project** e selecione o repositório.
2. Caso a raiz do repositório contenha a pasta `Planweek`, defina **Base directory** como `Planweek` (o `netlify.toml` já configura `publish = "public"` e `functions = "netlify/functions"` automaticamente).
3. Em **Site configuration → Environment variables**, adicione:
   - `SESSION_SECRET`: gere uma string de 64 caracteres hexadecimais (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
   - `COOKIE_SECURE`: `true`
   - `TURSO_DATABASE_URL`: a URL `libsql://...` do seu banco Turso.
   - `TURSO_AUTH_TOKEN`: o token de acesso do seu banco Turso.
   - `AUTO_SEED`: `true` (cria automaticamente as tabelas e os dados iniciais de demonstração no primeiro acesso caso o banco na nuvem esteja vazio).
