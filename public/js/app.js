/* =============================================================================
   Planweek — Aplicação Cliente (T09)
   Implementa a Agenda Semanal/Diária, Validador de Conflitos em Tempo Real,
   Recorrência Semanal, Busca Rápida (< 3s) e Cadastros da Clínica.
   ============================================================================= */
(function () {
  const NOMES_DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

  const estado = {
    usuario: null,
    config: null,
    profissionais: [],
    pacientes: [],
    profissionalId: null,
    modoVisao: 'semanal', // 'semanal' | 'diaria'
    dataRef: hojeISO(),
    agendamentos: [],
    bloqueios: [],
    agendamentoSelecionado: null,
  };

  function hojeISO() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function formatarBR(iso) {
    if (!iso) return '';
    const [a, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${a}`;
  }

  function diaSemana(iso) {
    const [a, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  }

  function somarDias(iso, dias) {
    const [a, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
  }

  function inicioSemana(iso) {
    const ds = diaSemana(iso);
    return somarDias(iso, ds === 0 ? -6 : 1 - ds);
  }

  async function api(url, opcoes = {}) {
    const resp = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...opcoes,
      body: opcoes.body ? JSON.stringify(opcoes.body) : undefined,
    });
    if (resp.status === 401) {
      location.href = '/?motivo=expirada';
      throw new Error('Sessão expirada.');
    }
    if (resp.status === 204) return null;
    const dados = await resp.json();
    if (!resp.ok) throw new Error(dados.erro || 'Operação não concluída.');
    return dados;
  }

  function alerta(texto, tipo = 'sucesso') {
    const el = document.getElementById('alerta-global');
    el.textContent = texto;
    el.className = `alerta alerta-${tipo}`;
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.add('oculto'), 5500);
  }

  // ---------- Inicialização ----------
  async function iniciar() {
    try {
      const sessao = await api('/api/auth/sessao');
      estado.usuario = sessao.usuario;
      document.getElementById('nome-usuario-logado').textContent = `● ${estado.usuario.nome}`;
      document.getElementById('perfil-usuario-logado').textContent = `Perfil: ${estado.usuario.perfil} • Sessão ativa`;

      // Oculta abas restritas conforme o perfil (RF-AUT-04)
      if (estado.usuario.perfil !== 'ADMINISTRADOR') {
        document.querySelectorAll('[data-permissao="auditoria:ler"], [data-permissao="usuarios:gerenciar"], [data-permissao="config:escrever"]').forEach((b) => b.classList.add('oculto'));
      }
      if (estado.usuario.perfil === 'PROFISSIONAL') {
        document.getElementById('painel-form-agendamento').classList.add('oculto');
        document.getElementById('btn-novo-agendamento').classList.add('oculto');
      }

      await carregarDadosBase();
      configurarEventos();
      await carregarAgenda();
    } catch (_) {
      location.href = '/';
    }
  }

  async function carregarDadosBase() {
    const [config, profissionais, pacientes] = await Promise.all([
      api('/api/configuracao'),
      api('/api/profissionais'),
      api('/api/pacientes?limite=100'),
    ]);
    estado.config = config;
    estado.profissionais = profissionais;
    estado.pacientes = pacientes;

    document.getElementById('info-duracao-sidebar').textContent = config.duracaoPadraoMin;
    document.getElementById('badge-expediente').textContent =
      `● Expediente: ${config.horaAbertura} às ${config.horaFechamento} (${config.duracaoPadraoMin}m)`;

    if (!estado.profissionalId && profissionais.length > 0) {
      estado.profissionalId = estado.usuario.profissionalId || profissionais[0].id;
    }

    renderizarSeletores();
    renderizarTabelaPacientes();
    renderizarTabelaProfissionais();
    preencherFormConfiguracao();
  }

  function renderizarSeletores() {
    const selAgenda = document.getElementById('select-profissional-agenda');
    const selFormProf = document.getElementById('ag-profissional');
    const selBlqProf = document.getElementById('blq-profissional');
    const selUsrProf = document.getElementById('usr-profissional');

    const opcoesProf = estado.profissionais
      .map((p) => `<option value="${p.id}">Profissional: ${p.nome} (${p.especialidade})</option>`)
      .join('');
    selAgenda.innerHTML = opcoesProf;
    selFormProf.innerHTML = estado.profissionais.map((p) => `<option value="${p.id}">${p.nome} — ${p.especialidade}</option>`).join('');
    selBlqProf.innerHTML = selFormProf.innerHTML;
    selUsrProf.innerHTML = `<option value="">Nenhum</option>${selFormProf.innerHTML}`;

    if (estado.profissionalId) {
      selAgenda.value = String(estado.profissionalId);
      selFormProf.value = String(estado.profissionalId);
      atualizarCorProfissional();
    }

    const selPac = document.getElementById('ag-paciente');
    selPac.innerHTML = estado.pacientes
      .map((p) => `<option value="${p.id}">${p.nomeCompleto}${p.cpf ? ` (CPF: ***.${p.cpf.slice(3, 6)}.${p.cpf.slice(6, 9)}-**)` : ''}</option>`)
      .join('');

    const selHora = document.getElementById('ag-hora');
    selHora.innerHTML = (estado.config.slots || [])
      .map((h) => `<option value="${h}">${h}</option>`)
      .join('');

    const inputData = document.getElementById('ag-data');
    if (!inputData.value) inputData.value = estado.dataRef;
  }

  function atualizarCorProfissional() {
    const prof = estado.profissionais.find((p) => p.id === Number(estado.profissionalId));
    if (prof) {
      document.getElementById('cor-profissional-ativo').style.background = prof.corAgenda;
    }
  }

  // ---------- Carregamento e Renderização da Grade (30 min / 24h / dd/mm/aaaa) ----------
  async function carregarAgenda() {
    if (!estado.profissionalId) return;
    const dias = obterDiasVisiveis();
    const inicio = dias[0];
    const fim = dias[dias.length - 1];

    document.getElementById('label-periodo-agenda').textContent =
      estado.modoVisao === 'diaria'
        ? `Dia: ${formatarBR(inicio)} (${NOMES_DIAS[diaSemana(inicio)]})`
        : `Semana: ${formatarBR(inicio)} a ${formatarBR(fim)}`;

    const prof = estado.profissionais.find((p) => p.id === Number(estado.profissionalId));
    document.getElementById('subtitulo-impressao').textContent =
      `Profissional: ${prof ? `${prof.nome} (${prof.especialidade})` : ''} | Período: ${formatarBR(inicio)} a ${formatarBR(fim)}`;

    const dados = await api(`/api/agendamentos?inicio=${inicio}&fim=${fim}&profissionalId=${estado.profissionalId}`);
    estado.agendamentos = dados.agendamentos || [];
    estado.bloqueios = dados.bloqueios || [];

    renderizarGrade(dias, prof);
    await validarConflitoTempoReal();
  }

  function obterDiasVisiveis() {
    if (estado.modoVisao === 'diaria') return [estado.dataRef];
    const seg = inicioSemana(estado.dataRef);
    const diasConfig = estado.config.diasFuncionamento || [1, 2, 3, 4, 5];
    const lista = [];
    for (let i = 0; i < 7; i += 1) {
      const dt = somarDias(seg, i);
      if (diasConfig.includes(diaSemana(dt))) lista.push(dt);
    }
    return lista.length ? lista : [seg];
  }

  function renderizarGrade(dias, prof) {
    const slots = estado.config.slots || [];
    const duracao = estado.config.duracaoPadraoMin || 30;
    const thead = document.getElementById('thead-agenda');
    const tbody = document.getElementById('tbody-agenda');

    // Conta vagas livres por dia (Heurística 1 da Unidade 3)
    const vagasPorDia = {};
    for (const dt of dias) {
      let livres = 0;
      for (const h of slots) {
        if (estadoSlot(dt, h, prof).tipo === 'livre') livres += 1;
      }
      vagasPorDia[dt] = livres;
    }

    thead.innerHTML = `<tr>
      <th class="col-horario">Horário</th>
      ${dias
        .map(
          (dt) => `<th>
            <div class="th-dia-titulo">
              <span>${NOMES_DIAS[diaSemana(dt)]}</span>
              <span class="badge-vagas">${vagasPorDia[dt]} livres</span>
            </div>
            <div class="th-dia-data">${formatarBR(dt)}</div>
          </th>`
        )
        .join('')}
    </tr>`;

    tbody.innerHTML = slots
      .map((hora) => {
        const [hh, mm] = hora.split(':').map(Number);
        const fimMin = hh * 60 + mm + duracao;
        const horaFim = `${String(Math.floor(fimMin / 60)).padStart(2, '0')}:${String(fimMin % 60).padStart(2, '0')}`;

        const celulas = dias
          .map((dt) => {
            const info = estadoSlot(dt, hora, prof);
            if (info.tipo === 'ocupado') {
              const ag = info.agendamento;
              const selecionado = estado.agendamentoSelecionado && estado.agendamentoSelecionado.id === ag.id ? 'slot-selecionado' : '';
              const tagSerie = ag.serieId ? ' • [↻ Semanal]' : ' • Avulso';
              return `<td>
                <div class="slot-card slot-ocupado-${ag.status} ${selecionado}" data-acao="editar" data-id="${ag.id}">
                  <strong>${ag.pacienteNome}</strong>
                  <span>${rotuloStatus(ag.status)}${tagSerie}</span>
                </div>
              </td>`;
            }
            if (info.tipo === 'bloqueado') {
              return `<td>
                <div class="slot-card slot-bloqueado" title="${info.bloqueio.motivo}">
                  <strong>[Bloqueio de Agenda]</strong>
                  <span>${info.bloqueio.motivo}</span>
                </div>
              </td>`;
            }
            if (info.tipo === 'fora-grade') {
              return `<td><div class="slot-card slot-indisponivel">Fora da grade</div></td>`;
            }
            return `<td>
              <div class="slot-card slot-livre" data-acao="novo" data-data="${dt}" data-hora="${hora}">
                <strong>＋ Horário Livre</strong>
                <span>Clique para agendar (${duracao}m)</span>
              </div>
            </td>`;
          })
          .join('');

        return `<tr>
          <td class="celula-horario">${hora}<small>(${horaFim})</small></td>
          ${celulas}
        </tr>`;
      })
      .join('');
  }

  function estadoSlot(data, hora, prof) {
    const ag = estado.agendamentos.find(
      (a) => a.data === data && a.horaInicio === hora && a.status !== 'CANCELADO'
    );
    if (ag) return { tipo: 'ocupado', agendamento: ag };

    const blq = estado.bloqueios.find((b) => b.data === data && b.horaInicio <= hora && b.horaFim > hora);
    if (blq) return { tipo: 'bloqueado', bloqueio: blq };

    if (prof && prof.disponibilidades && prof.disponibilidades.length > 0) {
      const ds = diaSemana(data);
      const naGrade = prof.disponibilidades.some(
        (d) => Number(d.diaSemana) === ds && d.horaInicio <= hora && d.horaFim > hora
      );
      if (!naGrade) return { tipo: 'fora-grade' };
    }
    return { tipo: 'livre' };
  }

  function rotuloStatus(st) {
    return (
      {
        AGENDADO: 'Agendado',
        CONFIRMADO: 'Confirmado',
        REALIZADO: 'Realizado',
        FALTA_PACIENTE: 'Falta',
        CANCELADO: 'Cancelado',
      }[st] || st
    );
  }

  // ---------- Painel de Agendamento e Validação em Tempo Real ----------
  function selecionarSlotLivre(data, hora) {
    limparFormularioAgendamento();
    document.getElementById('ag-profissional').value = String(estado.profissionalId);
    document.getElementById('ag-data').value = data;
    document.getElementById('ag-hora').value = hora;
    validarConflitoTempoReal();
  }

  function selecionarAgendamento(id) {
    const ag = estado.agendamentos.find((a) => a.id === Number(id));
    if (!ag) return;
    estado.agendamentoSelecionado = ag;

    document.getElementById('titulo-painel-agendamento').textContent = `▸ Agendamento #${ag.id}`;
    document.getElementById('ag-id').value = ag.id;
    document.getElementById('ag-serie-id').value = ag.serieId || '';
    document.getElementById('ag-paciente').value = String(ag.pacienteId);
    document.getElementById('ag-profissional').value = String(ag.profissionalId);
    document.getElementById('ag-data').value = ag.data;
    document.getElementById('ag-hora').value = ag.horaInicio;
    document.getElementById('ag-status').value = ag.status;

    document.getElementById('ag-recorrente').checked = Boolean(ag.serieId);
    document.getElementById('ag-recorrente').disabled = true;
    document.getElementById('opcoes-recorrencia').classList.add('oculto');
    document.getElementById('opcoes-escopo-serie').classList.toggle('oculto', !ag.serieId);

    document.getElementById('btn-salvar-agendamento').textContent = '✓ Atualizar Status';
    document.getElementById('acoes-edicao-ag').classList.remove('oculto');

    carregarAgenda();
  }

  function limparFormularioAgendamento() {
    estado.agendamentoSelecionado = null;
    document.getElementById('titulo-painel-agendamento').textContent = '▸ Registrar / Editar Agendamento';
    document.getElementById('ag-id').value = '';
    document.getElementById('ag-serie-id').value = '';
    document.getElementById('ag-profissional').value = String(estado.profissionalId || '');
    document.getElementById('ag-status').value = 'AGENDADO';
    document.getElementById('ag-recorrente').disabled = false;
    document.getElementById('ag-recorrente').checked = false;
    document.getElementById('opcoes-recorrencia').classList.add('oculto');
    document.getElementById('opcoes-escopo-serie').classList.add('oculto');
    document.getElementById('btn-salvar-agendamento').textContent = '✓ Confirmar Agendamento';
    document.getElementById('acoes-edicao-ag').classList.add('oculto');
    validarConflitoTempoReal();
  }

  async function validarConflitoTempoReal() {
    const idEdicao = Number(document.getElementById('ag-id').value) || null;
    const pacienteId = Number(document.getElementById('ag-paciente').value);
    const profissionalId = Number(document.getElementById('ag-profissional').value);
    const data = document.getElementById('ag-data').value;
    const horaInicio = document.getElementById('ag-hora').value;
    const recorrente = !idEdicao && document.getElementById('ag-recorrente').checked;
    const quantidadeSemanas = Number(document.getElementById('ag-semanas').value) || 4;

    const box = document.getElementById('box-validacao-conflito');
    const txt = document.getElementById('texto-validacao-conflito');
    const btnSalvar = document.getElementById('btn-salvar-agendamento');

    if (!pacienteId || !profissionalId || !data || !horaInicio) {
      btnSalvar.disabled = true;
      return;
    }

    if (recorrente) {
      const fimSerie = somarDias(data, (quantidadeSemanas - 1) * 7);
      document.getElementById('resumo-serie-recorrencia').textContent =
        `Dia fixo: Toda ${NOMES_DIAS[diaSemana(data)]} às ${horaInicio} (${quantidadeSemanas} semanas, até ${formatarBR(fimSerie)})`;
    }

    try {
      const res = await api('/api/agendamentos/pre-validar', {
        method: 'POST',
        body: {
          pacienteId,
          profissionalId,
          data,
          horaInicio,
          recorrente,
          quantidadeSemanas,
          ignorarIds: idEdicao ? [idEdicao] : [],
        },
      });
      if (res.valido) {
        box.className = 'box-validacao ok';
        txt.textContent = recorrente
          ? `Nenhuma sobreposição encontrada nas ${res.totalDatas} semanas da recorrência.`
          : `Horário de ${horaInicio} em ${formatarBR(data)} disponível sem conflitos.`;
        btnSalvar.disabled = false;
      } else {
        box.className = 'box-validacao conflito';
        const resumo = res.conflitos.map((c) => `${c.dataBR}: ${c.motivos[0]}`).join(' | ');
        txt.textContent = `Conflito detectado — ${resumo}`;
        btnSalvar.disabled = !idEdicao; // Em criação, desabilita confirmação se houver conflito (Heurística 5)
      }
    } catch (e) {
      box.className = 'box-validacao conflito';
      txt.textContent = e.message;
    }
  }

  // ---------- Cadastros, Relatórios e Auditoria ----------
  function renderizarTabelaPacientes(lista = estado.pacientes) {
    const tbody = document.getElementById('tbody-pacientes');
    tbody.innerHTML = lista
      .map(
        (p) => `<tr>
          <td><strong>${p.nomeCompleto}</strong></td>
          <td>${p.cpf || '—'}</td>
          <td>${p.telefone}</td>
          <td>${p.ativo ? 'Ativo' : 'Inativo'}</td>
          <td>
            <button class="btn btn-secundario btn-pequeno" data-editar-pac="${p.id}" type="button">Editar</button>
          </td>
        </tr>`
      )
      .join('');
  }

  function renderizarTabelaProfissionais() {
    const tbody = document.getElementById('tbody-profissionais');
    tbody.innerHTML = estado.profissionais
      .map((p) => {
        const dias = [...new Set((p.disponibilidades || []).map((d) => NOMES_DIAS[d.diaSemana].slice(0, 3)))].join(', ');
        return `<tr>
          <td><span class="ponto-cor" style="background:${p.corAgenda}"></span></td>
          <td><strong>${p.nome}</strong></td>
          <td>${p.especialidade}</td>
          <td>${p.registroConselho || '—'}</td>
          <td>${dias || 'Expediente geral'}</td>
        </tr>`;
      })
      .join('');
  }

  async function carregarRelatorio() {
    const iniInput = document.getElementById('rel-inicio');
    const fimInput = document.getElementById('rel-fim');
    if (!iniInput.value) iniInput.value = inicioSemana(estado.dataRef);
    if (!fimInput.value) fimInput.value = somarDias(iniInput.value, 6);

    const rel = await api(`/api/agendamentos/relatorio?inicio=${iniInput.value}&fim=${fimInput.value}`);
    const r = rel.resumo;
    document.getElementById('kpis-relatorio').innerHTML = `
      <div class="card-kpi"><span>Total no período</span><strong>${r.total}</strong></div>
      <div class="card-kpi"><span>Confirmados / Agendados</span><strong>${r.CONFIRMADO + r.AGENDADO}</strong></div>
      <div class="card-kpi"><span>Realizados</span><strong>${r.REALIZADO}</strong></div>
      <div class="card-kpi"><span>Recorrentes Semanais</span><strong>${r.recorrentes}</strong></div>
      <div class="card-kpi"><span>Cancelados / Faltas</span><strong>${r.CANCELADO + r.FALTA_PACIENTE}</strong></div>
      <div class="card-kpi"><span>Aproveitamento</span><strong>${r.taxaAproveitamento}%</strong></div>
    `;
    document.getElementById('tbody-relatorio').innerHTML = rel.agendamentos
      .map(
        (a) => `<tr>
          <td>${formatarBR(a.data)}</td>
          <td>${a.horaInicio} – ${a.horaFim}</td>
          <td>${a.pacienteNome}</td>
          <td>${a.profissionalNome}</td>
          <td>${a.serieId ? '[↻ Semanal]' : 'Avulso'}</td>
          <td>${rotuloStatus(a.status)}</td>
        </tr>`
      )
      .join('');
  }

  async function carregarAuditoria() {
    const logs = await api('/api/auditoria?limite=100');
    document.getElementById('tbody-auditoria').innerHTML = logs
      .map(
        (l) => `<tr>
          <td>${formatarBR(l.dataHora.slice(0, 10))} ${l.dataHora.slice(11, 19)}</td>
          <td>${l.usuarioNome || `#${l.usuarioId}`}</td>
          <td><strong>${l.operacao}</strong></td>
          <td>${l.agendamentoId ? `#${l.agendamentoId}` : '—'}</td>
          <td><code style="font-size:0.78rem;">${l.detalhes || ''}</code></td>
        </tr>`
      )
      .join('');
  }

  async function carregarUsuarios() {
    const lista = await api('/api/usuarios');
    document.getElementById('tbody-usuarios').innerHTML = lista
      .map(
        (u) => `<tr>
          <td><strong>${u.nome}</strong></td>
          <td>${u.login}</td>
          <td>${u.perfil}</td>
          <td>${u.ativo ? 'Ativo' : 'Inativo'}</td>
        </tr>`
      )
      .join('');
  }

  function preencherFormConfiguracao() {
    if (!estado.config) return;
    document.getElementById('cfg-nome').value = estado.config.nomeClinica;
    document.getElementById('cfg-abertura').value = estado.config.horaAbertura;
    document.getElementById('cfg-fechamento').value = estado.config.horaFechamento;
    document.getElementById('cfg-duracao').value = estado.config.duracaoPadraoMin;
    document.getElementById('cfg-sessao').value = estado.config.tempoSessaoMin;
  }

  // ---------- Eventos de Interface e Atalhos ----------
  function configurarEventos() {
    // Navegação entre abas
    document.querySelectorAll('#menu-navegacao .nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#menu-navegacao .nav-btn').forEach((b) => b.classList.remove('ativo'));
        btn.classList.add('ativo');
        const aba = btn.dataset.aba;
        document.querySelectorAll('.conteudo-aba').forEach((sec) => sec.classList.add('oculto'));
        document.getElementById(`aba-${aba}`).classList.remove('oculto');
        document.getElementById('toolbar-agenda').classList.toggle('oculto', aba !== 'agenda');
        if (aba === 'relatorios') carregarRelatorio();
        if (aba === 'auditoria') carregarAuditoria();
        if (aba === 'usuarios') carregarUsuarios();
      });
    });

    // Logout
    document.getElementById('btn-sair').addEventListener('click', async () => {
      await api('/api/auth/logout', { method: 'POST' });
      location.href = '/?motivo=saiu';
    });

    // Busca rápida de pacientes com debounce de 250ms (RNF-US-02 / RK-04)
    const inputBusca = document.getElementById('input-busca-rapida');
    const dropBusca = document.getElementById('dropdown-busca-rapida');
    let timerBusca = null;
    inputBusca.addEventListener('input', () => {
      clearTimeout(timerBusca);
      const termo = inputBusca.value.trim();
      if (!termo) {
        dropBusca.classList.add('oculto');
        return;
      }
      timerBusca = setTimeout(async () => {
        const encontrados = await api(`/api/pacientes?termo=${encodeURIComponent(termo)}&limite=10`);
        if (encontrados.length === 0) {
          dropBusca.innerHTML = `<div class="item-busca"><span>Nenhum paciente encontrado para "${termo}"</span></div>`;
        } else {
          dropBusca.innerHTML = encontrados
            .map(
              (p) => `<div class="item-busca" data-pac-id="${p.id}">
                <strong>${p.nomeCompleto}</strong>
                <span>Tel: ${p.telefone}</span>
              </div>`
            )
            .join('');
        }
        dropBusca.classList.remove('oculto');
      }, 220);
    });

    dropBusca.addEventListener('click', (e) => {
      const item = e.target.closest('[data-pac-id]');
      if (!item) return;
      document.getElementById('ag-paciente').value = item.dataset.pacId;
      dropBusca.classList.add('oculto');
      inputBusca.value = '';
      validarConflitoTempoReal();
      alerta('Paciente selecionado no formulário de agendamento.', 'info');
    });

    // Seletor de profissional e navegação de datas
    document.getElementById('select-profissional-agenda').addEventListener('change', (e) => {
      estado.profissionalId = Number(e.target.value);
      document.getElementById('ag-profissional').value = String(estado.profissionalId);
      atualizarCorProfissional();
      carregarAgenda();
    });

    document.getElementById('btn-periodo-anterior').addEventListener('click', () => {
      estado.dataRef = somarDias(estado.dataRef, estado.modoVisao === 'diaria' ? -1 : -7);
      carregarAgenda();
    });
    document.getElementById('btn-periodo-proximo').addEventListener('click', () => {
      estado.dataRef = somarDias(estado.dataRef, estado.modoVisao === 'diaria' ? 1 : 7);
      carregarAgenda();
    });
    document.getElementById('btn-hoje').addEventListener('click', () => {
      estado.dataRef = hojeISO();
      carregarAgenda();
    });

    document.getElementById('btn-visao-diaria').addEventListener('click', () => {
      estado.modoVisao = 'diaria';
      document.getElementById('btn-visao-diaria').classList.add('ativo');
      document.getElementById('btn-visao-semanal').classList.remove('ativo');
      carregarAgenda();
    });
    document.getElementById('btn-visao-semanal').addEventListener('click', () => {
      estado.modoVisao = 'semanal';
      document.getElementById('btn-visao-semanal').classList.add('ativo');
      document.getElementById('btn-visao-diaria').classList.remove('ativo');
      carregarAgenda();
    });

    document.getElementById('btn-imprimir-agenda').addEventListener('click', () => window.print());
    document.getElementById('btn-novo-agendamento').addEventListener('click', limparFormularioAgendamento);
    document.getElementById('btn-limpar-form-ag').addEventListener('click', limparFormularioAgendamento);

    // Clique na grade de horários
    document.getElementById('tbody-agenda').addEventListener('click', (e) => {
      const card = e.target.closest('.slot-card');
      if (!card) return;
      if (card.dataset.acao === 'novo') selecionarSlotLivre(card.dataset.data, card.dataset.hora);
      if (card.dataset.acao === 'editar') selecionarAgendamento(card.dataset.id);
    });

    // Validação em tempo real ao mudar campos do agendamento
    ['ag-paciente', 'ag-profissional', 'ag-data', 'ag-hora', 'ag-semanas'].forEach((id) => {
      document.getElementById(id).addEventListener('change', validarConflitoTempoReal);
    });
    document.getElementById('ag-recorrente').addEventListener('change', (e) => {
      document.getElementById('opcoes-recorrencia').classList.toggle('oculto', !e.target.checked);
      validarConflitoTempoReal();
    });

    // Submissão de Novo Agendamento ou Atualização de Status
    document.getElementById('form-agendamento').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const idEdicao = document.getElementById('ag-id').value;
        if (idEdicao) {
          await api(`/api/agendamentos/${idEdicao}/status`, {
            method: 'PATCH',
            body: { status: document.getElementById('ag-status').value },
          });
          alerta('Status do agendamento atualizado com sucesso!');
        } else {
          const recorrente = document.getElementById('ag-recorrente').checked;
          const res = await api('/api/agendamentos', {
            method: 'POST',
            body: {
              pacienteId: Number(document.getElementById('ag-paciente').value),
              profissionalId: Number(document.getElementById('ag-profissional').value),
              data: document.getElementById('ag-data').value,
              horaInicio: document.getElementById('ag-hora').value,
              status: document.getElementById('ag-status').value,
              recorrente,
              quantidadeSemanas: Number(document.getElementById('ag-semanas').value) || 4,
            },
          });
          alerta(
            recorrente
              ? `Recorrência semanal criada (${res.agendamentos.length} semanas reservadas)!`
              : 'Agendamento registrado com sucesso!'
          );
        }
        limparFormularioAgendamento();
        await carregarAgenda();
      } catch (err) {
        alerta(err.message, 'erro');
      }
    });

    // Remarcação (RF-AGE-04)
    document.getElementById('btn-remarcar-ag').addEventListener('click', async () => {
      const id = document.getElementById('ag-id').value;
      if (!id) return;
      const escopoEl = document.querySelector('input[name="ag-escopo"]:checked');
      try {
        const res = await api(`/api/agendamentos/${id}/remarcar`, {
          method: 'PUT',
          body: {
            novaData: document.getElementById('ag-data').value,
            novaHoraInicio: document.getElementById('ag-hora').value,
            novoProfissionalId: Number(document.getElementById('ag-profissional').value),
            escopo: escopoEl ? escopoEl.value : 'APENAS_ESTE',
          },
        });
        alerta(`Atendimento remarcado (${res.agendamentos.length} ocorrência(s) atualizada(s))!`);
        limparFormularioAgendamento();
        await carregarAgenda();
      } catch (err) {
        alerta(err.message, 'erro');
      }
    });

    // Modal de Cancelamento (RF-AGE-05)
    document.getElementById('btn-abrir-cancelar-ag').addEventListener('click', () => {
      if (!estado.agendamentoSelecionado) return;
      const ag = estado.agendamentoSelecionado;
      const escopoEl = document.querySelector('input[name="ag-escopo"]:checked');
      const escopo = escopoEl ? escopoEl.value : 'APENAS_ESTE';
      document.getElementById('resumo-modal-cancelamento').textContent =
        `Paciente: ${ag.pacienteNome} | Data: ${formatarBR(ag.data)} às ${ag.horaInicio} | Escopo: ${escopo === 'ESTE_E_PROXIMOS' ? 'Este e próximos da série' : 'Apenas este atendimento'}`;
      document.getElementById('input-motivo-cancelamento').value = '';
      document.getElementById('modal-cancelamento').classList.remove('oculto');
    });
    document.getElementById('btn-fechar-modal-cancelar').addEventListener('click', () => {
      document.getElementById('modal-cancelamento').classList.add('oculto');
    });
    document.getElementById('btn-confirmar-cancelamento').addEventListener('click', async () => {
      const id = document.getElementById('ag-id').value;
      const motivo = document.getElementById('input-motivo-cancelamento').value.trim();
      const escopoEl = document.querySelector('input[name="ag-escopo"]:checked');
      try {
        await api(`/api/agendamentos/${id}/cancelar`, {
          method: 'POST',
          body: { motivo, escopo: escopoEl ? escopoEl.value : 'APENAS_ESTE' },
        });
        document.getElementById('modal-cancelamento').classList.add('oculto');
        alerta('Agendamento cancelado e horário liberado na grade!');
        limparFormularioAgendamento();
        await carregarAgenda();
      } catch (err) {
        alerta(err.message, 'erro');
      }
    });

    // CRUD Pacientes
    document.getElementById('form-paciente').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const id = document.getElementById('pac-id').value;
        const body = {
          nomeCompleto: document.getElementById('pac-nome').value,
          cpf: document.getElementById('pac-cpf').value,
          dataNascimento: document.getElementById('pac-nascimento').value,
          telefone: document.getElementById('pac-telefone').value,
          email: document.getElementById('pac-email').value,
          observacoes: document.getElementById('pac-obs').value,
        };
        if (id) await api(`/api/pacientes/${id}`, { method: 'PUT', body });
        else await api('/api/pacientes', { method: 'POST', body });
        document.getElementById('form-paciente').reset();
        document.getElementById('pac-id').value = '';
        await carregarDadosBase();
        alerta('Paciente salvo com sucesso!');
      } catch (err) {
        alerta(err.message, 'erro');
      }
    });
    document.getElementById('btn-limpar-paciente').addEventListener('click', () => {
      document.getElementById('form-paciente').reset();
      document.getElementById('pac-id').value = '';
    });
    document.getElementById('tbody-pacientes').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-editar-pac]');
      if (!btn) return;
      const p = estado.pacientes.find((x) => x.id === Number(btn.dataset.editarPac));
      if (!p) return;
      document.getElementById('pac-id').value = p.id;
      document.getElementById('pac-nome').value = p.nomeCompleto;
      document.getElementById('pac-cpf').value = p.cpf || '';
      document.getElementById('pac-nascimento').value = p.dataNascimento || '';
      document.getElementById('pac-telefone').value = p.telefone;
      document.getElementById('pac-email').value = p.email || '';
      document.getElementById('pac-obs').value = p.observacoes || '';
    });
    document.getElementById('filtro-lista-pacientes').addEventListener('input', async (e) => {
      const lista = await api(`/api/pacientes?termo=${encodeURIComponent(e.target.value)}&inativos=true`);
      renderizarTabelaPacientes(lista);
    });

    // CRUD Profissionais e Bloqueios
    document.getElementById('form-profissional').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const dias = [...document.querySelectorAll('#checkboxes-dias-prof input:checked')].map((c) => Number(c.value));
        const horaInicio = document.getElementById('prof-hora-ini').value;
        const horaFim = document.getElementById('prof-hora-fim').value;
        await api('/api/profissionais', {
          method: 'POST',
          body: {
            nome: document.getElementById('prof-nome').value,
            especialidade: document.getElementById('prof-especialidade').value,
            registroConselho: document.getElementById('prof-registro').value,
            corAgenda: document.getElementById('prof-cor').value,
            disponibilidades: dias.map((diaSemana) => ({ diaSemana, horaInicio, horaFim })),
          },
        });
        document.getElementById('form-profissional').reset();
        await carregarDadosBase();
        alerta('Profissional e grade semanal cadastrados!');
      } catch (err) {
        alerta(err.message, 'erro');
      }
    });

    document.getElementById('form-bloqueio').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const profId = document.getElementById('blq-profissional').value;
        await api(`/api/profissionais/${profId}/bloqueios`, {
          method: 'POST',
          body: {
            data: document.getElementById('blq-data').value,
            horaInicio: document.getElementById('blq-inicio').value,
            horaFim: document.getElementById('blq-fim').value,
            motivo: document.getElementById('blq-motivo').value,
          },
        });
        alerta('Bloqueio de agenda registrado!');
        await carregarAgenda();
      } catch (err) {
        alerta(err.message, 'erro');
      }
    });

    // Relatórios, Auditoria, Usuários e Configurações
    document.getElementById('btn-filtrar-relatorio').addEventListener('click', carregarRelatorio);
    document.getElementById('btn-atualizar-auditoria').addEventListener('click', carregarAuditoria);

    document.getElementById('form-usuario').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/usuarios', {
          method: 'POST',
          body: {
            nome: document.getElementById('usr-nome').value,
            login: document.getElementById('usr-login').value,
            senha: document.getElementById('usr-senha').value,
            perfil: document.getElementById('usr-perfil').value,
            profissionalId: document.getElementById('usr-profissional').value || null,
          },
        });
        document.getElementById('form-usuario').reset();
        await carregarUsuarios();
        alerta('Usuário criado com sucesso!');
      } catch (err) {
        alerta(err.message, 'erro');
      }
    });

    document.getElementById('form-configuracao').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/configuracao', {
          method: 'PUT',
          body: {
            nomeClinica: document.getElementById('cfg-nome').value,
            horaAbertura: document.getElementById('cfg-abertura').value,
            horaFechamento: document.getElementById('cfg-fechamento').value,
            duracaoPadraoMin: Number(document.getElementById('cfg-duracao').value),
            tempoSessaoMin: Number(document.getElementById('cfg-sessao').value),
          },
        });
        await carregarDadosBase();
        await carregarAgenda();
        alerta('Configurações da clínica atualizadas!');
      } catch (err) {
        alerta(err.message, 'erro');
      }
    });

    // Modal de Ajuda (F1) e Atalho Esc (Heurísticas 4 e 6)
    document.getElementById('btn-abrir-ajuda').addEventListener('click', () => {
      document.getElementById('modal-ajuda').classList.remove('oculto');
    });
    document.getElementById('btn-fechar-ajuda').addEventListener('click', () => {
      document.getElementById('modal-ajuda').classList.add('oculto');
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'F1') {
        e.preventDefault();
        document.getElementById('modal-ajuda').classList.remove('oculto');
      }
      if (e.key === 'Escape') {
        document.getElementById('modal-ajuda').classList.add('oculto');
        document.getElementById('modal-cancelamento').classList.add('oculto');
        document.getElementById('dropdown-busca-rapida').classList.add('oculto');
      }
    });
  }

  iniciar();
})();
