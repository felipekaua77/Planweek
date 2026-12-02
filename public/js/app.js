/* =============================================================================
   Planweek — Aplicação Cliente (T09)
   Implementa a Agenda Semanal/Diária, Validador de Conflitos em Tempo Real,
   Recorrência Semanal, Busca Rápida (< 3s) e Cadastros da Clínica.
   ============================================================================= */
(function () {
  const NOMES_DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

  const PERMISSOES_PERFIL = {
    ADMINISTRADOR: [
      'agenda:ler', 'agendamentos:escrever',
      'pacientes:ler', 'pacientes:escrever', 'pacientes:clinico', 'pacientes:anonimizar',
      'profissionais:ler', 'profissionais:escrever',
      'config:ler', 'config:escrever',
      'usuarios:gerenciar', 'auditoria:ler', 'relatorios:ler',
    ],
    RECEPCAO: [
      'agenda:ler', 'agendamentos:escrever',
      'pacientes:ler', 'pacientes:escrever',
      'profissionais:ler', 'config:ler', 'relatorios:ler',
    ],
    PROFISSIONAL: [
      'agenda:ler', 'pacientes:ler', 'pacientes:clinico', 'profissionais:ler', 'config:ler',
    ],
  };

  const estado = {
    usuario: null,
    config: null,
    profissionais: [],
    todosProfissionais: [],
    pacientes: [],
    todosPacientes: [],
    usuarios: [],
    pacienteParaAnonimizar: null,
    profissionalId: null,
    modoVisao: 'semanal', // 'semanal' | 'diaria'
    dataRef: hojeISO(),
    agendamentos: [],
    bloqueios: [],
    agendamentoSelecionado: null,
  };

  function temPermissao(acao) {
    if (!estado.usuario) return false;
    const lista = PERMISSOES_PERFIL[estado.usuario.perfil] || [];
    return lista.includes(acao);
  }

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

  /** Sanitiza strings dinâmicas antes de interpolar em innerHTML (prevenção contra XSS/HTML Injection). */
  function escaparHtml(valor) {
    if (valor == null) return '';
    return String(valor)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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

      // Oculta abas e formulários restritos conforme o perfil (RF-AUT-04)
      document.querySelectorAll('[data-permissao]').forEach((el) => {
        if (!temPermissao(el.dataset.permissao)) {
          el.classList.add('oculto');
        }
      });
      if (estado.usuario.perfil === 'PROFISSIONAL') {
        document.getElementById('painel-form-agendamento').classList.add('oculto');
        document.getElementById('btn-novo-agendamento').classList.add('oculto');
        const cardClinico = document.getElementById('card-clinico-profissional');
        if (cardClinico) cardClinico.classList.remove('oculto');
      }

      await carregarDadosBase();
      configurarEventos();
      await carregarAgenda();

      if (estado.usuario.precisaTrocarSenha) {
        abrirModalAlterarSenha(true);
      }
    } catch (_) {
      location.href = '/';
    }
  }

  async function carregarDadosBase() {
    const [config, profissionais, todosProfissionais, pacientes, todosPacientes] = await Promise.all([
      api('/api/configuracao'),
      api('/api/profissionais'),
      api('/api/profissionais?inativos=true'),
      api('/api/pacientes?limite=100'),
      api('/api/pacientes?inativos=true&limite=100'),
    ]);
    estado.config = config;
    estado.profissionais = profissionais;
    estado.todosProfissionais = todosProfissionais;
    estado.pacientes = pacientes;
    estado.todosPacientes = todosPacientes;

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
      .map((p) => `<option value="${escaparHtml(p.id)}">Profissional: ${escaparHtml(p.nome)} (${escaparHtml(p.especialidade)})</option>`)
      .join('');
    selAgenda.innerHTML = opcoesProf;
    selFormProf.innerHTML = estado.profissionais
      .map((p) => `<option value="${escaparHtml(p.id)}">${escaparHtml(p.nome)} — ${escaparHtml(p.especialidade)}</option>`)
      .join('');
    selBlqProf.innerHTML = selFormProf.innerHTML;
    selUsrProf.innerHTML = `<option value="">Nenhum</option>${selFormProf.innerHTML}`;

    if (estado.profissionalId) {
      selAgenda.value = String(estado.profissionalId);
      selFormProf.value = String(estado.profissionalId);
      atualizarCorProfissional();
    }

    const selPac = document.getElementById('ag-paciente');
    selPac.innerHTML = estado.pacientes
      .map(
        (p) =>
          `<option value="${escaparHtml(p.id)}">${escaparHtml(p.nomeCompleto)}${
            p.cpf ? ` (CPF: ***.${escaparHtml(p.cpf.slice(3, 6))}.${escaparHtml(p.cpf.slice(6, 9))}-**)` : ''
          }</option>`
      )
      .join('');

    const selHora = document.getElementById('ag-hora');
    selHora.innerHTML = (estado.config.slots || [])
      .map((h) => `<option value="${escaparHtml(h)}">${escaparHtml(h)}</option>`)
      .join('');

    const inputData = document.getElementById('ag-data');
    if (!inputData.value) inputData.value = estado.dataRef;
    const inputBlqData = document.getElementById('blq-data');
    if (inputBlqData && !inputBlqData.value) inputBlqData.value = estado.dataRef;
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
    renderizarTabelaBloqueios();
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
                <div class="slot-card slot-ocupado-${escaparHtml(ag.status)} ${selecionado}" data-acao="editar" data-id="${escaparHtml(ag.id)}">
                  <strong>${escaparHtml(ag.pacienteNome)}</strong>
                  <span>${escaparHtml(rotuloStatus(ag.status))}${tagSerie}</span>
                </div>
              </td>`;
            }
            if (info.tipo === 'bloqueado') {
              const btnRem = temPermissao('agendamentos:escrever')
                ? `<button type="button" class="btn btn-perigo btn-pequeno" style="margin-top:0.25rem;padding:0.1rem 0.35rem;font-size:0.7rem;" data-acao="remover-bloqueio" data-bloqueio-id="${escaparHtml(info.bloqueio.id)}">× Liberar</button>`
                : '';
              return `<td>
                <div class="slot-card slot-bloqueado" title="${escaparHtml(info.bloqueio.motivo)}">
                  <strong>[Bloqueio de Agenda]</strong>
                  <span>${escaparHtml(info.bloqueio.motivo)}</span>
                  ${btnRem}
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

  function abrirModalAlterarSenha(obrigatoria = false) {
    document.getElementById('form-alterar-senha').reset();
    const aviso = document.getElementById('aviso-troca-obrigatoria');
    const btnFechar = document.getElementById('btn-fechar-alterar-senha');
    if (obrigatoria) {
      aviso.classList.remove('oculto');
      btnFechar.classList.add('oculto');
    } else {
      aviso.classList.add('oculto');
      btnFechar.classList.remove('oculto');
    }
    document.getElementById('modal-alterar-senha').classList.remove('oculto');
  }

  // ---------- Cadastros, Relatórios e Auditoria ----------
  function renderizarTabelaPacientes(lista = estado.todosPacientes) {
    const tbody = document.getElementById('tbody-pacientes');
    const podeEditar = temPermissao('pacientes:escrever');
    const podeClinico = temPermissao('pacientes:clinico');
    const podeAnonimizar = temPermissao('pacientes:anonimizar');

    tbody.innerHTML = lista
      .map((p) => {
        const anon = Boolean(p.anonimizadoEm);
        const seloLgpd = anon
          ? '<span style="color:#991b1b;font-weight:700;">Anonimizado</span>'
          : p.consentimentoLgpd
            ? '<span style="color:#166534;font-weight:600;">Consentido</span>'
            : '<span style="color:#92400e;">Pendente</span>';

        const botoes = [];
        if (podeEditar && !anon) {
          botoes.push(`<button class="btn btn-secundario btn-pequeno" data-editar-pac="${escaparHtml(p.id)}" type="button">Editar</button>`);
          botoes.push(
            `<button class="btn ${p.ativo ? 'btn-perigo' : 'btn-sucesso'} btn-pequeno" data-alternar-pac="${escaparHtml(p.id)}" data-ativo="${p.ativo ? '1' : '0'}" type="button">${p.ativo ? 'Inativar' : 'Reativar'}</button>`
          );
        } else if (podeClinico && !podeEditar && !anon) {
          botoes.push(`<button class="btn btn-primario btn-pequeno" data-clinico-pac="${escaparHtml(p.id)}" type="button">Clínico</button>`);
        }
        botoes.push(`<button class="btn btn-secundario btn-pequeno" data-exportar-lgpd="${escaparHtml(p.id)}" type="button">Exportar LGPD</button>`);
        if (podeAnonimizar && !anon) {
          botoes.push(`<button class="btn btn-perigo btn-pequeno" data-anonimizar-pac="${escaparHtml(p.id)}" type="button">Anonimizar</button>`);
        }

        return `<tr>
          <td><strong>${escaparHtml(p.nomeCompleto)}</strong></td>
          <td>${escaparHtml(p.cpf || '—')}</td>
          <td>${escaparHtml(p.telefone || '—')}</td>
          <td>${seloLgpd}</td>
          <td>${p.ativo ? 'Ativo' : 'Inativo'}</td>
          <td style="display:flex;gap:0.35rem;flex-wrap:wrap;">${botoes.join('')}</td>
        </tr>`;
      })
      .join('');
  }

  function renderizarTabelaProfissionais() {
    const tbody = document.getElementById('tbody-profissionais');
    const podeEditar = temPermissao('profissionais:escrever');
    tbody.innerHTML = estado.todosProfissionais
      .map((p) => {
        const dias = [...new Set((p.disponibilidades || []).map((d) => NOMES_DIAS[d.diaSemana].slice(0, 3)))].join(', ');
        const acoes = podeEditar
          ? `<button class="btn btn-secundario btn-pequeno" data-editar-prof="${escaparHtml(p.id)}" type="button">Editar</button>
             <button class="btn ${p.ativo ? 'btn-perigo' : 'btn-sucesso'} btn-pequeno" data-alternar-prof="${escaparHtml(p.id)}" data-ativo="${p.ativo ? '1' : '0'}" type="button">
               ${p.ativo ? 'Inativar' : 'Reativar'}
             </button>`
          : '—';
        return `<tr>
          <td><span class="ponto-cor" style="background:${escaparHtml(p.corAgenda)}"></span></td>
          <td><strong>${escaparHtml(p.nome)}</strong></td>
          <td>${escaparHtml(p.especialidade)}</td>
          <td>${escaparHtml(p.registroConselho || '—')}</td>
          <td>${escaparHtml(dias || 'Expediente geral')}</td>
          <td>${p.ativo ? 'Ativo' : 'Inativo'}</td>
          <td style="display:flex;gap:0.35rem;flex-wrap:wrap;">${acoes}</td>
        </tr>`;
      })
      .join('');
  }

  function renderizarTabelaBloqueios() {
    const tbody = document.getElementById('tbody-bloqueios');
    if (!tbody) return;
    const podeRemover = temPermissao('agendamentos:escrever');
    if (!estado.bloqueios || estado.bloqueios.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" style="color:var(--cinza-500);">Nenhum bloqueio no período selecionado.</td></tr>`;
      return;
    }
    tbody.innerHTML = estado.bloqueios
      .map(
        (b) => `<tr>
          <td>${escaparHtml(formatarBR(b.data))}</td>
          <td>${escaparHtml(b.horaInicio)} – ${escaparHtml(b.horaFim)}</td>
          <td>${escaparHtml(b.motivo)}</td>
          <td>
            ${
              podeRemover
                ? `<button class="btn btn-perigo btn-pequeno" data-remover-blq="${escaparHtml(b.id)}" type="button">Remover</button>`
                : '—'
            }
          </td>
        </tr>`
      )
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
      <div class="card-kpi"><span>Total no período</span><strong>${Number(r.total) || 0}</strong></div>
      <div class="card-kpi"><span>Confirmados / Agendados</span><strong>${Number(r.CONFIRMADO + r.AGENDADO) || 0}</strong></div>
      <div class="card-kpi"><span>Realizados</span><strong>${Number(r.REALIZADO) || 0}</strong></div>
      <div class="card-kpi"><span>Recorrentes Semanais</span><strong>${Number(r.recorrentes) || 0}</strong></div>
      <div class="card-kpi"><span>Cancelados / Faltas</span><strong>${Number(r.CANCELADO + r.FALTA_PACIENTE) || 0}</strong></div>
      <div class="card-kpi"><span>Aproveitamento</span><strong>${Number(r.taxaAproveitamento) || 0}%</strong></div>
    `;
    document.getElementById('tbody-relatorio').innerHTML = rel.agendamentos
      .map(
        (a) => `<tr>
          <td>${escaparHtml(formatarBR(a.data))}</td>
          <td>${escaparHtml(a.horaInicio)} – ${escaparHtml(a.horaFim)}</td>
          <td>${escaparHtml(a.pacienteNome)}</td>
          <td>${escaparHtml(a.profissionalNome)}</td>
          <td>${a.serieId ? '[↻ Semanal]' : 'Avulso'}</td>
          <td>${escaparHtml(rotuloStatus(a.status))}</td>
        </tr>`
      )
      .join('');
  }

  async function carregarAuditoria() {
    const logs = await api('/api/auditoria?limite=100');
    document.getElementById('tbody-auditoria').innerHTML = logs
      .map(
        (l) => `<tr>
          <td>${escaparHtml(formatarBR(l.dataHora.slice(0, 10)))} ${escaparHtml(l.dataHora.slice(11, 19))}</td>
          <td>${escaparHtml(l.usuarioNome || `#${l.usuarioId}`)}</td>
          <td><strong>${escaparHtml(l.operacao)}</strong></td>
          <td>${l.agendamentoId ? `#${escaparHtml(l.agendamentoId)}` : '—'}</td>
          <td><code style="font-size:0.78rem;">${escaparHtml(l.detalhes || '')}</code></td>
        </tr>`
      )
      .join('');
  }

  async function carregarUsuarios() {
    const lista = await api('/api/usuarios');
    estado.usuarios = lista;
    document.getElementById('tbody-usuarios').innerHTML = lista
      .map((u) => {
        const ehProprio = estado.usuario && estado.usuario.id === u.id;
        const prof = u.profissionalId
          ? estado.todosProfissionais.find((p) => Number(p.id) === Number(u.profissionalId))
          : null;
        const infoPerfil = prof ? `${u.perfil} (${prof.nome})` : u.perfil;
        const avisoTroca = u.precisaTrocarSenha
          ? '<br><small style="color:#b45309;">Troca de senha pendente</small>'
          : '';
        const botoes = [];
        if (!ehProprio) {
          botoes.push(`<button class="btn btn-secundario btn-pequeno" data-editar-usr="${escaparHtml(u.id)}" type="button">Editar</button>`);
          botoes.push(`<button class="btn btn-secundario btn-pequeno" data-redefinir-usr="${escaparHtml(u.id)}" type="button">Redefinir Senha</button>`);
          botoes.push(
            `<button class="btn ${u.ativo ? 'btn-perigo' : 'btn-sucesso'} btn-pequeno" data-alternar-usr="${escaparHtml(u.id)}" data-ativo="${u.ativo ? '1' : '0'}" type="button">${u.ativo ? 'Inativar' : 'Reativar'}</button>`
          );
        } else {
          botoes.push('<small style="color:var(--cinza-500);">Sessão atual</small>');
        }
        return `<tr>
          <td><strong>${escaparHtml(u.nome)}</strong>${avisoTroca}</td>
          <td>${escaparHtml(u.login)}</td>
          <td>${escaparHtml(infoPerfil)}</td>
          <td>${u.ativo ? 'Ativo' : 'Inativo'}</td>
          <td style="display:flex;gap:0.35rem;flex-wrap:wrap;">${botoes.join('')}</td>
        </tr>`;
      })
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
          dropBusca.innerHTML = `<div class="item-busca"><span>Nenhum paciente encontrado para "${escaparHtml(termo)}"</span></div>`;
        } else {
          dropBusca.innerHTML = encontrados
            .map(
              (p) => `<div class="item-busca" data-pac-id="${escaparHtml(p.id)}">
                <strong>${escaparHtml(p.nomeCompleto)}</strong>
                <span>Tel: ${escaparHtml(p.telefone)}</span>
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
    document.getElementById('tbody-agenda').addEventListener('click', async (e) => {
      const btnBlq = e.target.closest('[data-acao="remover-bloqueio"]');
      if (btnBlq) {
        try {
          await api(`/api/profissionais/${estado.profissionalId}/bloqueios/${btnBlq.dataset.bloqueioId}`, {
            method: 'DELETE',
          });
          alerta('Bloqueio removido e horário liberado na agenda!');
          await carregarAgenda();
        } catch (err) {
          alerta(err.message, 'erro');
        }
        return;
      }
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

    // CRUD Pacientes + Conformidade LGPD
    function limparFormPaciente() {
      document.getElementById('form-paciente').reset();
      document.getElementById('pac-id').value = '';
      const info = document.getElementById('pac-consentimento-info');
      if (info) info.textContent = 'Art. 7º e Art. 18 da Lei nº 13.709/2018 (LGPD).';
    }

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
          consentimentoLgpd: document.getElementById('pac-consentimento-lgpd').checked,
        };
        if (temPermissao('pacientes:clinico')) {
          body.observacoesClinicas = document.getElementById('pac-obs-clinicas').value;
        }
        if (id) await api(`/api/pacientes/${id}`, { method: 'PUT', body });
        else await api('/api/pacientes', { method: 'POST', body });
        limparFormPaciente();
        await carregarDadosBase();
        alerta('Paciente salvo com sucesso!');
      } catch (err) {
        alerta(err.message, 'erro');
      }
    });
    document.getElementById('btn-limpar-paciente').addEventListener('click', limparFormPaciente);

    const formClinProf = document.getElementById('form-obs-clinicas-prof');
    if (formClinProf) {
      formClinProf.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = document.getElementById('clin-pac-id').value;
        if (!id) {
          alerta('Selecione um paciente clicando em "Clínico" na tabela ao lado.', 'erro');
          return;
        }
        try {
          await api(`/api/pacientes/${id}/observacoes-clinicas`, {
            method: 'PATCH',
            body: { observacoesClinicas: document.getElementById('clin-obs-texto').value },
          });
          await carregarDadosBase();
          alerta('Observações clínicas sigilosas salvas com auditoria!');
        } catch (err) {
          alerta(err.message, 'erro');
        }
      });
    }

    document.getElementById('btn-abrir-termo-lgpd').addEventListener('click', () => {
      document.getElementById('modal-termo-lgpd').classList.remove('oculto');
    });
    document.getElementById('btn-fechar-termo-lgpd').addEventListener('click', () => {
      document.getElementById('modal-termo-lgpd').classList.add('oculto');
    });

    document.getElementById('btn-fechar-anonimizar').addEventListener('click', () => {
      estado.pacienteParaAnonimizar = null;
      document.getElementById('modal-anonimizar-lgpd').classList.add('oculto');
    });
    document.getElementById('btn-confirmar-anonimizar').addEventListener('click', async () => {
      if (!estado.pacienteParaAnonimizar) return;
      const motivo = document.getElementById('input-motivo-anonimizar').value.trim();
      try {
        await api(`/api/pacientes/${estado.pacienteParaAnonimizar.id}/anonimizar`, {
          method: 'POST',
          body: { motivo },
        });
        document.getElementById('modal-anonimizar-lgpd').classList.add('oculto');
        estado.pacienteParaAnonimizar = null;
        await carregarDadosBase();
        await carregarAgenda();
        alerta('Paciente anonimizado conforme LGPD (histórico estatístico preservado).');
      } catch (err) {
        alerta(err.message, 'erro');
      }
    });

    document.getElementById('tbody-pacientes').addEventListener('click', async (e) => {
      const btnExp = e.target.closest('[data-exportar-lgpd]');
      if (btnExp) {
        try {
          const dados = await api(`/api/pacientes/${btnExp.dataset.exportarLgpd}/exportar-lgpd`);
          const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `planweek-lgpd-paciente-${btnExp.dataset.exportarLgpd}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          alerta('Relatório de dados do titular (LGPD) exportado em JSON!');
        } catch (err) {
          alerta(err.message, 'erro');
        }
        return;
      }

      const btnAnon = e.target.closest('[data-anonimizar-pac]');
      if (btnAnon) {
        const p = estado.todosPacientes.find((x) => x.id === Number(btnAnon.dataset.anonimizarPac));
        if (!p) return;
        estado.pacienteParaAnonimizar = p;
        document.getElementById('resumo-modal-anonimizar').textContent =
          `Paciente: ${p.nomeCompleto} (ID #${p.id})`;
        document.getElementById('input-motivo-anonimizar').value = '';
        document.getElementById('modal-anonimizar-lgpd').classList.remove('oculto');
        return;
      }

      const btnClin = e.target.closest('[data-clinico-pac]');
      if (btnClin) {
        const p = estado.todosPacientes.find((x) => x.id === Number(btnClin.dataset.clinicoPac));
        if (!p) return;
        document.getElementById('clin-pac-id').value = p.id;
        document.getElementById('clin-pac-nome').value = p.nomeCompleto;
        document.getElementById('clin-obs-texto').value = p.observacoesClinicas || '';
        return;
      }

      const btnAlt = e.target.closest('[data-alternar-pac]');
      if (btnAlt) {
        try {
          const id = btnAlt.dataset.alternarPac;
          const novoAtivo = btnAlt.dataset.ativo !== '1';
          await api(`/api/pacientes/${id}/ativo`, { method: 'PATCH', body: { ativo: novoAtivo } });
          await carregarDadosBase();
          alerta(novoAtivo ? 'Paciente reativado com sucesso!' : 'Paciente inativado (histórico preservado).');
        } catch (err) {
          alerta(err.message, 'erro');
        }
        return;
      }
      const btn = e.target.closest('[data-editar-pac]');
      if (!btn) return;
      const p = estado.todosPacientes.find((x) => x.id === Number(btn.dataset.editarPac));
      if (!p) return;
      document.getElementById('pac-id').value = p.id;
      document.getElementById('pac-nome').value = p.nomeCompleto;
      document.getElementById('pac-cpf').value = p.cpf || '';
      document.getElementById('pac-nascimento').value = p.dataNascimento || '';
      document.getElementById('pac-telefone').value = p.telefone;
      document.getElementById('pac-email').value = p.email || '';
      document.getElementById('pac-obs').value = p.observacoes || '';
      if (temPermissao('pacientes:clinico')) {
        document.getElementById('pac-obs-clinicas').value = p.observacoesClinicas || '';
      }
      document.getElementById('pac-consentimento-lgpd').checked = Boolean(p.consentimentoLgpd);
      const info = document.getElementById('pac-consentimento-info');
      if (info) {
        info.textContent = p.consentimentoLgpdEm
          ? `Consentimento registrado em ${formatarBR(p.consentimentoLgpdEm.slice(0, 10))} às ${p.consentimentoLgpdEm.slice(11, 16)}.`
          : 'Consentimento ainda não registrado.';
      }
    });
    document.getElementById('filtro-lista-pacientes').addEventListener('input', async (e) => {
      const lista = await api(`/api/pacientes?termo=${encodeURIComponent(e.target.value)}&inativos=true`);
      renderizarTabelaPacientes(lista);
    });

    // CRUD Profissionais e Bloqueios
    document.getElementById('form-profissional').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const id = document.getElementById('prof-id').value;
        const dias = [...document.querySelectorAll('#checkboxes-dias-prof input:checked')].map((c) => Number(c.value));
        const horaInicio = document.getElementById('prof-hora-ini').value;
        const horaFim = document.getElementById('prof-hora-fim').value;
        const body = {
          nome: document.getElementById('prof-nome').value,
          especialidade: document.getElementById('prof-especialidade').value,
          registroConselho: document.getElementById('prof-registro').value,
          corAgenda: document.getElementById('prof-cor').value,
          disponibilidades: dias.map((diaSemana) => ({ diaSemana, horaInicio, horaFim })),
        };
        if (id) {
          await api(`/api/profissionais/${id}`, { method: 'PUT', body });
        } else {
          await api('/api/profissionais', { method: 'POST', body });
        }
        document.getElementById('form-profissional').reset();
        document.getElementById('prof-id').value = '';
        await carregarDadosBase();
        await carregarAgenda();
        alerta(id ? 'Profissional e grade atualizados!' : 'Profissional e grade semanal cadastrados!');
      } catch (err) {
        alerta(err.message, 'erro');
      }
    });
    const btnLimparProf = document.getElementById('btn-limpar-profissional');
    if (btnLimparProf) {
      btnLimparProf.addEventListener('click', () => {
        document.getElementById('form-profissional').reset();
        document.getElementById('prof-id').value = '';
      });
    }
    document.getElementById('tbody-profissionais').addEventListener('click', async (e) => {
      const btnAlt = e.target.closest('[data-alternar-prof]');
      if (btnAlt) {
        try {
          const id = btnAlt.dataset.alternarProf;
          const novoAtivo = btnAlt.dataset.ativo !== '1';
          await api(`/api/profissionais/${id}/ativo`, { method: 'PATCH', body: { ativo: novoAtivo } });
          await carregarDadosBase();
          await carregarAgenda();
          alerta(novoAtivo ? 'Profissional reativado!' : 'Profissional inativado.');
        } catch (err) {
          alerta(err.message, 'erro');
        }
        return;
      }
      const btnEd = e.target.closest('[data-editar-prof]');
      if (!btnEd) return;
      const p = estado.todosProfissionais.find((x) => x.id === Number(btnEd.dataset.editarProf));
      if (!p) return;
      document.getElementById('prof-id').value = p.id;
      document.getElementById('prof-nome').value = p.nome;
      document.getElementById('prof-especialidade').value = p.especialidade;
      document.getElementById('prof-registro').value = p.registroConselho || '';
      document.getElementById('prof-cor').value = p.corAgenda || '#2563eb';
      const diasAtivos = new Set((p.disponibilidades || []).map((d) => Number(d.diaSemana)));
      document.querySelectorAll('#checkboxes-dias-prof input').forEach((chk) => {
        chk.checked = diasAtivos.size === 0 ? Number(chk.value) <= 5 : diasAtivos.has(Number(chk.value));
      });
      if (p.disponibilidades && p.disponibilidades.length > 0) {
        document.getElementById('prof-hora-ini').value = p.disponibilidades[0].horaInicio;
        document.getElementById('prof-hora-fim').value = p.disponibilidades[0].horaFim;
      }
    });
    const tbodyBlq = document.getElementById('tbody-bloqueios');
    if (tbodyBlq) {
      tbodyBlq.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-remover-blq]');
        if (!btn) return;
        try {
          await api(`/api/profissionais/${estado.profissionalId}/bloqueios/${btn.dataset.removerBlq}`, {
            method: 'DELETE',
          });
          alerta('Bloqueio de agenda removido!');
          await carregarAgenda();
        } catch (err) {
          alerta(err.message, 'erro');
        }
      });
    }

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

    // Alterar própria senha (qualquer perfil)
    document.getElementById('btn-abrir-alterar-senha').addEventListener('click', () => {
      abrirModalAlterarSenha(false);
    });
    document.getElementById('btn-fechar-alterar-senha').addEventListener('click', () => {
      document.getElementById('modal-alterar-senha').classList.add('oculto');
    });
    document.getElementById('form-alterar-senha').addEventListener('submit', async (e) => {
      e.preventDefault();
      const senhaAtual = document.getElementById('alt-senha-atual').value;
      const novaSenha = document.getElementById('alt-senha-nova').value;
      const confirma = document.getElementById('alt-senha-confirma').value;
      if (novaSenha !== confirma) {
        alerta('A confirmação da nova senha não confere.', 'erro');
        return;
      }
      try {
        const res = await api('/api/auth/alterar-senha', {
          method: 'POST',
          body: { senhaAtual, novaSenha },
        });
        estado.usuario = res.usuario;
        document.getElementById('modal-alterar-senha').classList.add('oculto');
        alerta('Senha alterada com sucesso!');
      } catch (err) {
        alerta(err.message, 'erro');
      }
    });

    // Gestão de Usuários e Perfis (inclui perfil PROFISSIONAL + Edição + Redefinição de Senha)
    function atualizarCampoProfissionalUsuario() {
      const ehProf = document.getElementById('usr-perfil').value === 'PROFISSIONAL';
      document.getElementById('grupo-usr-profissional').classList.toggle('oculto', !ehProf);
      document.getElementById('usr-profissional').required = ehProf;
      if (!ehProf) document.getElementById('usr-profissional').value = '';
    }
    function limparFormUsuario() {
      document.getElementById('form-usuario').reset();
      document.getElementById('usr-id').value = '';
      document.getElementById('titulo-form-usuario').textContent = 'Novo Usuário';
      document.getElementById('btn-salvar-usuario').textContent = 'Criar Usuário';
      document.getElementById('usr-senha').required = true;
      document.getElementById('grupo-usr-senha').classList.remove('oculto');
      document.getElementById('usr-trocar-senha').checked = true;
      atualizarCampoProfissionalUsuario();
    }
    document.getElementById('usr-perfil').addEventListener('change', atualizarCampoProfissionalUsuario);
    document.getElementById('btn-limpar-usuario').addEventListener('click', limparFormUsuario);

    document.getElementById('form-usuario').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const id = document.getElementById('usr-id').value;
        const perfil = document.getElementById('usr-perfil').value;
        const body = {
          nome: document.getElementById('usr-nome').value,
          login: document.getElementById('usr-login').value,
          perfil,
          profissionalId: perfil === 'PROFISSIONAL' ? Number(document.getElementById('usr-profissional').value) || null : null,
          precisaTrocarSenha: document.getElementById('usr-trocar-senha').checked,
        };
        const senhaInformada = document.getElementById('usr-senha').value;
        if (!id || senhaInformada) body.senha = senhaInformada;

        if (id) await api(`/api/usuarios/${id}`, { method: 'PUT', body });
        else await api('/api/usuarios', { method: 'POST', body });
        limparFormUsuario();
        await carregarUsuarios();
        alerta(id ? 'Usuário atualizado com sucesso!' : 'Usuário criado com sucesso!');
      } catch (err) {
        alerta(err.message, 'erro');
      }
    });

    document.getElementById('btn-fechar-redefinir-senha').addEventListener('click', () => {
      document.getElementById('modal-redefinir-senha').classList.add('oculto');
    });
    document.getElementById('form-redefinir-senha').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('redef-usr-id').value;
      const senha = document.getElementById('redef-usr-senha').value;
      const precisaTrocarSenha = document.getElementById('redef-exigir-troca').checked;
      try {
        await api(`/api/usuarios/${id}`, {
          method: 'PUT',
          body: { senha, precisaTrocarSenha },
        });
        document.getElementById('modal-redefinir-senha').classList.add('oculto');
        await carregarUsuarios();
        alerta('Senha redefinida com sucesso!');
      } catch (err) {
        alerta(err.message, 'erro');
      }
    });

    document.getElementById('tbody-usuarios').addEventListener('click', async (e) => {
      const btnEd = e.target.closest('[data-editar-usr]');
      if (btnEd) {
        const u = estado.usuarios.find((x) => x.id === Number(btnEd.dataset.editarUsr));
        if (!u) return;
        document.getElementById('usr-id').value = u.id;
        document.getElementById('usr-nome').value = u.nome;
        document.getElementById('usr-login').value = u.login;
        document.getElementById('usr-perfil').value = u.perfil;
        atualizarCampoProfissionalUsuario();
        if (u.profissionalId) document.getElementById('usr-profissional').value = String(u.profissionalId);
        document.getElementById('usr-trocar-senha').checked = Boolean(u.precisaTrocarSenha);
        document.getElementById('usr-senha').value = '';
        document.getElementById('usr-senha').required = false;
        document.getElementById('grupo-usr-senha').classList.add('oculto');
        document.getElementById('titulo-form-usuario').textContent = `Editar Usuário (${u.login})`;
        document.getElementById('btn-salvar-usuario').textContent = 'Salvar Alterações';
        return;
      }

      const btnRedef = e.target.closest('[data-redefinir-usr]');
      if (btnRedef) {
        const u = estado.usuarios.find((x) => x.id === Number(btnRedef.dataset.redefinirUsr));
        if (!u) return;
        document.getElementById('redef-usr-id').value = u.id;
        document.getElementById('resumo-modal-redefinir').textContent =
          `Usuário: ${u.nome} (login: ${u.login} | perfil: ${u.perfil})`;
        document.getElementById('redef-usr-senha').value = '';
        document.getElementById('redef-exigir-troca').checked = true;
        document.getElementById('modal-redefinir-senha').classList.remove('oculto');
        return;
      }

      const btn = e.target.closest('[data-alternar-usr]');
      if (!btn) return;
      try {
        const id = btn.dataset.alternarUsr;
        const novoAtivo = btn.dataset.ativo !== '1';
        await api(`/api/usuarios/${id}/ativo`, { method: 'PATCH', body: { ativo: novoAtivo } });
        await carregarUsuarios();
        alerta(novoAtivo ? 'Usuário reativado!' : 'Usuário inativado e sessão bloqueada.');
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
