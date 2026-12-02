const Paciente = require('../domain/Paciente');
const { ErroValidacao, ErroNaoEncontrado, ErroPermissao } = require('../domain/erros');
const { OperacaoAuditoria } = require('../domain/enums');
const { dataLocalISO, dataHoraLocalISO } = require('../domain/datas');

/**
 * Cadastro, edição, inativação, busca de pacientes e conformidade LGPD
 * (RF-PAC-01 a RF-PAC-04 / HU-03 / LGPD Art. 18 — sigilo clínico, consentimento, portabilidade e anonimização).
 */
class PacienteService {
  constructor({ pacienteRepo, agendamentoRepo = null, auditoria = null, relogio = () => new Date() }) {
    this.pacienteRepo = pacienteRepo;
    this.agendamentoRepo = agendamentoRepo;
    this.auditoria = auditoria;
    this.relogio = relogio;
  }

  pesquisar(filtros) {
    return this.pacienteRepo.pesquisar(filtros);
  }

  obter(id) {
    const paciente = this.pacienteRepo.buscarPorId(Number(id));
    if (!paciente) throw new ErroNaoEncontrado('Paciente');
    return paciente;
  }

  #podeAcessarClinico(executor) {
    if (!executor) return true; // chamadas internas (seed/testes sem executor)
    return typeof executor.temPermissao === 'function' && executor.temPermissao('pacientes:clinico');
  }

  criar(dados, executor = null) {
    const podeClinico = this.#podeAcessarClinico(executor);
    const consentimento = Boolean(dados.consentimentoLgpd);
    const paciente = new Paciente({
      ...dados,
      observacoesClinicas: podeClinico ? dados.observacoesClinicas : null,
      consentimentoLgpd: consentimento,
      consentimentoLgpdEm: consentimento ? dataHoraLocalISO(this.relogio()) : null,
      anonimizadoEm: null,
      id: null,
      ativo: true,
    });
    paciente.validar(dataLocalISO(this.relogio()));
    this.#validarCpfUnico(paciente);
    return this.pacienteRepo.salvar(paciente);
  }

  atualizar(id, dados, executor = null) {
    const atual = this.obter(id);
    if (atual.anonimizadoEm) {
      throw new ErroValidacao('Este paciente foi anonimizado (LGPD) e não pode mais ser editado.');
    }
    const podeClinico = this.#podeAcessarClinico(executor);
    const consentimento = dados.consentimentoLgpd !== undefined ? Boolean(dados.consentimentoLgpd) : atual.consentimentoLgpd;
    let consentimentoEm = atual.consentimentoLgpdEm;
    if (consentimento && !consentimentoEm) {
      consentimentoEm = dataHoraLocalISO(this.relogio());
    } else if (!consentimento) {
      consentimentoEm = null;
    }

    const paciente = new Paciente({
      ...atual,
      ...dados,
      observacoesClinicas:
        podeClinico && dados.observacoesClinicas !== undefined
          ? dados.observacoesClinicas
          : atual.observacoesClinicas,
      consentimentoLgpd: consentimento,
      consentimentoLgpdEm: consentimentoEm,
      anonimizadoEm: atual.anonimizadoEm,
      id: atual.id,
      ativo: atual.ativo,
    });
    paciente.validar(dataLocalISO(this.relogio()));
    this.#validarCpfUnico(paciente);
    return this.pacienteRepo.salvar(paciente);
  }

  /** Atualização exclusiva das observações clínicas sigilosas (Profissional / Administrador — LGPD). */
  atualizarObservacoesClinicas(id, observacoesClinicas, executor) {
    if (!this.#podeAcessarClinico(executor)) {
      throw new ErroPermissao('Apenas profissionais de saúde ou administradores podem acessar observações clínicas.');
    }
    const atual = this.obter(id);
    if (atual.anonimizadoEm) {
      throw new ErroValidacao('Paciente anonimizado (LGPD) não aceita alterações clínicas.');
    }
    const paciente = new Paciente({ ...atual, observacoesClinicas });
    paciente.validar(dataLocalISO(this.relogio()));
    const salvo = this.pacienteRepo.salvar(paciente);
    if (this.auditoria) {
      this.auditoria.registrar(executor, OperacaoAuditoria.LGPD, {
        detalhes: { acao: 'atualizar_observacoes_clinicas', pacienteId: salvo.id },
      });
    }
    return salvo;
  }

  /** Inativação lógica preservando o histórico (RF-PAC-03 / RN-05). */
  alterarAtivo(id, ativo) {
    const paciente = this.obter(id);
    if (paciente.anonimizadoEm && ativo) {
      throw new ErroValidacao('Um paciente anonimizado (LGPD) não pode ser reativado.');
    }
    if (ativo) paciente.ativar();
    else paciente.inativar();
    return this.pacienteRepo.salvar(paciente);
  }

  /** LGPD Art. 18 — Exportação/Portabilidade dos dados do titular (com auditoria). */
  exportarDadosTitular(id, executor) {
    const paciente = this.obter(id);
    const historico = this.agendamentoRepo
      ? this.agendamentoRepo
          .listarPorPeriodo({ dataInicio: '1900-01-01', dataFim: '2999-12-31', pacienteId: paciente.id })
          .map((a) => ({
            id: a.id,
            data: a.data,
            horaInicio: a.horaInicio,
            horaFim: a.horaFim,
            profissional: a.profissionalNome,
            status: a.status,
            recorrente: Boolean(a.serieId),
            motivoCancelamento: a.motivoCancelamento || null,
          }))
      : [];

    if (this.auditoria) {
      this.auditoria.registrar(executor, OperacaoAuditoria.LGPD, {
        detalhes: { acao: 'exportar_dados_titular', pacienteId: paciente.id },
      });
    }

    return {
      documento: 'Relatório de Dados Pessoais do Titular — LGPD (Lei nº 13.709/2018, Art. 18)',
      geradoEm: dataHoraLocalISO(this.relogio()),
      titular: paciente.paraUsuario(executor),
      totalAgendamentos: historico.length,
      agendamentos: historico,
    };
  }

  /**
   * LGPD Art. 18 — Anonimização irreversível dos dados pessoais identificáveis,
   * preservando estatísticas e integridade dos agendamentos históricos (RN-05).
   */
  anonimizar(id, { motivo = '' } = {}, executor) {
    const textoMotivo = String(motivo || '').trim();
    if (textoMotivo.length < 5) {
      throw new ErroValidacao('Informe o motivo da anonimização (mínimo 5 caracteres).');
    }
    const atual = this.obter(id);
    if (atual.anonimizadoEm) {
      throw new ErroValidacao('Este paciente já foi anonimizado anteriormente.');
    }
    const agora = dataHoraLocalISO(this.relogio());
    const anonimizado = new Paciente({
      id: atual.id,
      nomeCompleto: `Paciente Anonimizado #${atual.id}`,
      cpf: null,
      dataNascimento: null,
      telefone: '',
      email: null,
      observacoes: null,
      observacoesClinicas: null,
      consentimentoLgpd: false,
      consentimentoLgpdEm: null,
      anonimizadoEm: agora,
      ativo: false,
    });
    const salvo = this.pacienteRepo.salvar(anonimizado);
    if (this.auditoria) {
      this.auditoria.registrar(executor, OperacaoAuditoria.LGPD, {
        detalhes: { acao: 'anonimizar_paciente', pacienteId: salvo.id, motivo: textoMotivo },
      });
    }
    return salvo;
  }

  #validarCpfUnico(paciente) {
    if (!paciente.cpf) return;
    const existente = this.pacienteRepo.buscarPorCpf(paciente.cpf);
    if (existente && existente.id !== paciente.id) {
      throw new ErroValidacao(`Já existe um paciente cadastrado com este CPF (${existente.nomeCompleto}).`);
    }
  }
}

module.exports = PacienteService;
