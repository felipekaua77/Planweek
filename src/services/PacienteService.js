const Paciente = require('../domain/Paciente');
const { ErroValidacao, ErroNaoEncontrado } = require('../domain/erros');
const { dataLocalISO } = require('../domain/datas');

/**
 * Cadastro, edição, inativação e busca de pacientes (RF-PAC-01 a RF-PAC-03 / HU-03).
 */
class PacienteService {
  constructor({ pacienteRepo, relogio = () => new Date() }) {
    this.pacienteRepo = pacienteRepo;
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

  criar(dados) {
    const paciente = new Paciente({ ...dados, id: null, ativo: true });
    paciente.validar(dataLocalISO(this.relogio()));
    this.#validarCpfUnico(paciente);
    return this.pacienteRepo.salvar(paciente);
  }

  atualizar(id, dados) {
    const atual = this.obter(id);
    const paciente = new Paciente({ ...atual, ...dados, id: atual.id, ativo: atual.ativo });
    paciente.validar(dataLocalISO(this.relogio()));
    this.#validarCpfUnico(paciente);
    return this.pacienteRepo.salvar(paciente);
  }

  /** Inativação lógica preservando o histórico (RF-PAC-03 / RN-05). */
  alterarAtivo(id, ativo) {
    const paciente = this.obter(id);
    if (ativo) paciente.ativar();
    else paciente.inativar();
    return this.pacienteRepo.salvar(paciente);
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
