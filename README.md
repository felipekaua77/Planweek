# Planweek — Sistema de Agendamento Semanal para Clínicas

O **Planweek** é uma aplicação web de agendamento semanal voltada para **recepcionistas, administradores e profissionais de saúde de clínicas** que precisam organizar consultas avulsas e tratamentos contínuos com recorrência semanal, sem sobreposição de horários.

- **Acesso local:** `http://localhost:3000`
- **Publicação em nuvem:** compatível com Netlify + Turso SQLite (configurado em `netlify.toml` e `netlify/functions/api.js`)
- **Disciplina:** Projeto Integrador II — Curso Técnico em Informática para Internet (IFCE — Campus Limoeiro do Norte)

---

## Funcionalidades

- **Agenda Diária e Semanal Interativa (`RF-VIS-01`, `RF-VIS-02`):** grade visual em blocos de 30 minutos (formato 24h e datas `dd/mm/aaaa`), filtro por profissional identificado por cor e contador de horários livres por dia.
- **Agendamento Avulso e Recorrência Semanal (`RF-AGE-01` a `RF-AGE-03`, `RN-01`, `RN-04`):** marcação rápida com opção de repetir semanalmente (2 a 52 semanas) e validação em tempo real de conflitos de profissional, paciente, expediente e bloqueios antes da gravação.
- **Remarcação, Cancelamento e Status (`RF-AGE-04` a `RF-AGE-06`):** alteração com escolha de escopo (*Apenas este* ou *Este e próximos da série*), motivo obrigatório no cancelamento e atualização de status (*Agendado*, *Confirmado*, *Realizado*, *Falta do Paciente* e *Cancelado*).
- **Gestão de Pacientes e Busca Rápida (`RF-PAC-01` a `RF-PAC-04`, `RN-05`):** cadastro com validação de CPF e telefone, busca global por nome/CPF/telefone em menos de 3 segundos e inativação lógica preservando o histórico.
- **Profissionais, Grades e Bloqueios (`RF-PRO-01` a `RF-PRO-03`, `RN-03`):** cadastro de profissionais, definição dos dias/horários semanais de atendimento e bloqueios pontuais (férias, reuniões, feriados).
- **Impressão A4, Relatórios e Auditoria (`RF-VIS-03`, `RF-VIS-04`, `RF-CFG-01`, `RF-CFG-02`):** folha limpa para impressão (`Ctrl+P`), relatório operacional com taxa de aproveitamento, parametrização da clínica sem editar código e registro automático de auditoria.
- **Autenticação e Controle de Acesso (`RF-AUT-01` a `RF-AUT-04`, `RNF-SEG-01/02`):** perfis *Administrador*, *Recepção* e *Profissional* (controle *deny-by-default*), hash de senhas com `scrypt`, proteção contra força bruta (`HTTP 429`), CSRF e expiração de sessão por inatividade.

---

## Requisitos

- **Node.js:** versão `18.0.0` ou superior (recomendado **Node.js 20 LTS**)
- **npm:** versão `9.0.0` ou superior (instalado junto com o Node.js)
- **Banco de dados:** **SQLite 3** (embutido via `better-sqlite3 ^11.10.0`, sem necessidade de instalar servidor de banco separado para uso local)
- **Navegador web moderno:** Mozilla Firefox, Google Chrome ou Microsoft Edge (versões atuais)
- **Git:** versão `2.30` ou superior (para clonar o repositório)

---

## Instalação

Execute os comandos abaixo no terminal, exatamente nesta ordem:

1. **Clonar o repositório do projeto:**
   ```bash
   git clone https://github.com/felipekaua77/Planweek.git
   ```

2. **Entrar na pasta do projeto:**
   ```bash
   cd Planweek
   ```

3. **Instalar as dependências:**
   ```bash
   npm install
   ```

4. **Configurar as variáveis de ambiente:**
   Copie o arquivo de exemplo `.env.example` para `.env`:
   ```bash
   cp .env.example .env
   ```
   Abra o arquivo `.env` e ajuste os valores conforme o seu ambiente (no uso local, os padrões já funcionam; em produção, defina um `SESSION_SECRET` forte):

   | Variável | Obrigatória | Descrição | Exemplo local |
   | :--- | :---: | :--- | :--- |
   | `NODE_ENV` | Não | Ambiente de execução (`development` ou `production`). | `development` |
   | `PORT` | Não | Porta HTTP do servidor local. | `3000` |
   | `DB_PATH` | Não | Caminho do arquivo do banco SQLite local. | `./data/planweek.db` |
   | `SESSION_SECRET` | Sim (em produção) | Chave secreta (mín. 32 caracteres) usada para assinar sessões. Gere com `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. | *(gerar localmente)* |
   | `COOKIE_SECURE` | Não | Defina `true` apenas quando o sistema rodar em HTTPS. | `false` |
   | `ADMIN_SENHA_INICIAL` | Não | Define uma senha inicial personalizada para o usuário `admin` na criação do banco vazio. | *(opcional)* |
   | `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` | Apenas nuvem | Credenciais do banco Turso (libSQL) ao publicar no Netlify. | *(ver seção Nuvem)* |

5. **Criar as tabelas e popular os dados iniciais fictícios de demonstração:**
   ```bash
   npm run seed:reset
   ```
   *(Opcional: execute `npm run db:status` para conferir as tabelas e registros criados no SQLite.)*

6. **Iniciar o servidor:**
   ```bash
   npm start
   ```

### Para saber se deu certo

1. O terminal exibirá a mensagem informando que o servidor do **Planweek** está ativo na porta `3000` (`http://localhost:3000`).
2. Abra `http://localhost:3000` no navegador. Deve aparecer a tela **Planweek — Agendamento semanal da clínica** com os campos **Usuário**, **Senha** e o botão **Entrar**.
3. Ao entrar com uma das contas de teste abaixo, o navegador abrirá a **Agenda Semanal** populada com profissionais e pacientes fictícios na semana atual.

---

## Como usar

### Contas de teste (somente dados fictícios)

Por segurança, nenhuma senha é armazenada em texto puro neste README. As contas de demonstração são criadas automaticamente pelo comando `npm run seed:reset`, usando apenas nomes, telefones e e-mails fictícios (`@exemplo.com`):

| Perfil | Login | Onde está a senha |
| :--- | :--- | :--- |
| **Administrador** | `admin` | Exibida no terminal ao rodar `npm run seed:reset` (ou configurada via variável `ADMIN_SENHA_INICIAL` no `.env` / gerador de demonstração em `src/database/inicializacao.js`). |
| **Recepção** | `recepcao` | Exibida no terminal ao rodar `npm run seed:reset` (definida para o ambiente local de demonstração em `src/database/inicializacao.js`). |

> **Aviso de privacidade (LGPD):** Todos os registros criados pelo script `seed:reset` (profissionais, pacientes e agendamentos) são integralmente fictícios e destinados apenas a testes e demonstração em sala.

### Guia de Usuário

O manual ilustrado passo a passo para cada perfil está disponível em:

- **PDF:** [`docs/Guia_de_Usuario_Planweek.pdf`](docs/Guia_de_Usuario_Planweek.pdf)
- **Word (editável):** [`docs/Guia_de_Usuario_Planweek.docx`](docs/Guia_de_Usuario_Planweek.docx)

Dentro do próprio sistema, também é possível pressionar **`F1`** ou clicar em **Abrir Manual On-line (F1)** no menu lateral para consultar o guia rápido.

---

## Testes

O projeto conta com **4 suítes e 35 testes automatizados** (unitários de domínio, regras de recorrência/conflitos e testes de segurança HTTP com Jest + Supertest):

```bash
# Executar toda a suíte de testes
npm test

# Executar com relatório de cobertura de código
npm run test:cobertura
```

---

## Estrutura de pastas

```text
Planweek/
├── docs/                  # Guia de Usuário (.pdf e .docx) e documentação de apoio
├── netlify/functions/     # Adaptador Serverless Function para publicação no Netlify
├── public/                # Interface web (HTML, CSS e JavaScript do cliente)
│   ├── index.html         # Tela de entrada (Login)
│   ├── app.html           # Aplicação principal (Agenda, Pacientes, Profissionais, Relatórios, Auditoria, Configurações)
│   ├── css/               # Folhas de estilo e layout de impressão A4 (@media print)
│   └── js/                # Lógica de interface (login.js e app.js)
├── src/                   # Código-fonte do servidor (Node.js + Express)
│   ├── config/            # Leitura e validação de variáveis de ambiente
│   ├── database/          # Esquema SQL, conexão SQLite, seed fictício, backup e sincronização Turso
│   ├── domain/            # Entidades, regras de negócio, datas, enums e erros de domínio
│   ├── middlewares/       # Autenticação, segurança (CSP, CSRF, rate limit) e tratamento de erros
│   ├── repositories/      # Acesso a dados em SQLite
│   ├── routes/            # Rotas REST da API (/api/auth, /api/agendamentos, /api/pacientes etc.)
│   └── services/          # Regras de serviço (agendamentos, recorrência, auditoria, usuários)
├── tests/                 # Testes unitários e de segurança (Jest + Supertest)
├── .env.example           # Modelo de variáveis de ambiente (sem segredos reais)
├── CHANGELOG.md           # Registro de versões do sistema e do Guia de Usuário
└── package.json           # Dependências e scripts npm
```

---

## Hospedagem em nuvem (Netlify + Turso SQLite)

O projeto está configurado com [`netlify.toml`](netlify.toml), a função [`netlify/functions/api.js`](netlify/functions/api.js) e [`src/database/tursoSync.js`](src/database/tursoSync.js) para persistência em nuvem via **Turso (libSQL / SQLite Cloud)**:

1. Crie um banco gratuito em [turso.tech](https://turso.tech) (`turso db create planweek`) e obtenha a URL (`libsql://...`) e o token de acesso.
2. No painel do **Netlify**, importe o repositório e configure **Site configuration → Environment variables**:
   - `SESSION_SECRET`: chave aleatória de 64 caracteres hexadecimais;
   - `COOKIE_SECURE`: `true`;
   - `TURSO_DATABASE_URL`: URL do banco Turso;
   - `TURSO_AUTH_TOKEN`: token JWT do Turso;
   - `AUTO_SEED`: `true` (popula os dados fictícios iniciais automaticamente se o banco estiver vazio).

---

## Histórico de versões

As alterações de funcionalidades, correções e versões do Guia de Usuário são registradas em [`CHANGELOG.md`](CHANGELOG.md).

---

## Equipe

| Integrante | Papel no projeto |
| :--- | :--- |
| **Ângela** | Requisitos, validação de regras de negócio, testes funcionais e revisão de documentação |
| **Felipe** | Arquitetura back-end/front-end, banco de dados SQLite, testes automatizados e publicação |
| **Luana** | Prototipação de interface, usabilidade, Guia de Usuário e homologação |

---

## Licença

Este projeto é distribuído sob a licença **MIT** (conforme `package.json`).
