const Profissional = require('../domain/Profissional');
const BloqueioAgenda = require('../domain/BloqueioAgenda');
const { ErroNaoEncontrado, ErroConflito } = require('../domain/erros');
const { formatarDataBR } = require('../domain/datas');

/**
 * Cadastro de profissionais, grade semanal e bloqueios (RF-PRO-01 a RF-PRO-03 / HU-04).
 */
class ProfissionalService {
  constructor({ profissionalRepo, bloqueioRepo, agendamentoRepo = null }) {
    this.profissionalRepo = profissionalRepo;
    this.bloqueioRepo = bloqueioRepo;
    this.agendamentoRepo = agendamentoRepo;
  }

  listar(filtros) {
    return this.profissionalRepo.listar(filtros);
  }

  obter(id) {
    const profissional = this.profissionalRepo.buscarPorId(Number(id));
    if (!profissional) throw new ErroNaoEncontrado('Profissional');
    return profissional;
  }

  criar(dados) {
    const profissional = new Profissional({ ...dados, id: null, ativo: true, disponibilidades: [] });
    profissional.validar();
    profissional.definirGrade(dados.disponibilidades || []);
    return this.profissionalRepo.salvar(profissional);
  }

  atualizar(id, dados) {
    const atual = this.obter(id);
    const profissional = new Profissional({ ...atual, ...dados, id: atual.id, ativo: atual.ativo, disponibilidades: atual.disponibilidades });
    profissional.validar();
    if (dados.disponibilidades) profissional.definirGrade(dados.disponibilidades);
    return this.profissionalRepo.salvar(profissional);
  }

  /** Substitui somente a grade semanal (RF-PRO-02). */
  definirGrade(id, disponibilidades) {
    const profissional = this.obter(id);
    profissional.definirGrade(disponibilidades);
    return this.profissionalRepo.salvar(profissional);
  }

  alterarAtivo(id, ativo) {
    const profissional = this.obter(id);
    if (ativo) profissional.ativar();
    else profissional.inativar();
    return this.profissionalRepo.salvar(profissional);
  }

  listarBloqueios(profissionalId, dataInicio, dataFim) {
    return this.bloqueioRepo.listarPorProfissionalEPeriodo(Number(profissionalId), dataInicio, dataFim);
  }

  /**
   * Registra bloqueio (RF-PRO-03). Se já houver atendimentos ativos no intervalo,
   * recusa e informa quais são, para que sejam remarcados antes.
   */
  bloquear(profissionalId, dados) {
    this.obter(profissionalId);
    const bloqueio = new BloqueioAgenda({ ...dados, profissionalId });
    bloqueio.validar();
    if (this.agendamentoRepo) {
      const afetados = this.agendamentoRepo
        .listarAtivosPorProfissionalEData(bloqueio.profissionalId, bloqueio.data)
        .filter((a) => bloqueio.sobrepoe(a.data, a.horaInicio, a.horaFim));
      if (afetados.length > 0) {
        throw new ErroConflito(
          'Existem atendimentos ativos no período do bloqueio. Remarque-os antes de bloquear.',
          afetados.map((a) => ({ data: a.data, dataBR: formatarDataBR(a.data), horaInicio: a.horaInicio, motivo: 'Atendimento já agendado' }))
        );
      }
    }
    return this.bloqueioRepo.salvar(bloqueio);
  }

  removerBloqueio(id, profissionalId = null) {
    const idNum = Number(id);
    if (profissionalId != null && typeof this.bloqueioRepo.buscarPorId === 'function') {
      const bloqueio = this.bloqueioRepo.buscarPorId(idNum);
      if (!bloqueio || bloqueio.profissionalId !== Number(profissionalId)) {
        throw new ErroNaoEncontrado('Bloqueio');
      }
    }
    if (!this.bloqueioRepo.remover(idNum)) throw new ErroNaoEncontrado('Bloqueio');
  }
}

module.exports = ProfissionalService;
