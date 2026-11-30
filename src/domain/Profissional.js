const { ErroValidacao } = require('./erros');
const DisponibilidadeSemanal = require('./DisponibilidadeSemanal');
const { NOMES_DIAS } = require('./datas');

const REGEX_COR = /^#[0-9a-f]{6}$/i;

/**
 * Profissional de saúde da clínica (RF-PRO-01) e sua grade semanal (RF-PRO-02).
 * Composição: a grade (DisponibilidadeSemanal) só existe junto do profissional.
 */
class Profissional {
  constructor({
    id = null,
    nome,
    especialidade,
    registroConselho = null,
    telefone = null,
    corAgenda = '#2563EB',
    ativo = true,
    disponibilidades = [],
  }) {
    this.id = id;
    this.nome = typeof nome === 'string' ? nome.trim() : nome;
    this.especialidade = typeof especialidade === 'string' ? especialidade.trim() : especialidade;
    this.registroConselho = registroConselho ? String(registroConselho).trim() : null;
    this.telefone = telefone ? String(telefone).replace(/\D/g, '') : null;
    this.corAgenda = corAgenda || '#2563EB';
    this.ativo = Boolean(ativo);
    this.disponibilidades = (disponibilidades || []).map((d) =>
      d instanceof DisponibilidadeSemanal ? d : new DisponibilidadeSemanal(d)
    );
  }

  validar() {
    if (!this.nome || this.nome.length < 3 || this.nome.length > 120) {
      throw new ErroValidacao('Informe o nome do profissional (entre 3 e 120 caracteres).');
    }
    if (!this.especialidade || this.especialidade.length < 3 || this.especialidade.length > 80) {
      throw new ErroValidacao('Informe a especialidade do profissional (entre 3 e 80 caracteres).');
    }
    if (this.registroConselho && this.registroConselho.length > 40) {
      throw new ErroValidacao('O registro no conselho deve ter no máximo 40 caracteres.');
    }
    if (!REGEX_COR.test(this.corAgenda)) throw new ErroValidacao('Cor da agenda inválida (use o formato #RRGGBB).');
    if (this.telefone && (this.telefone.length < 10 || this.telefone.length > 11)) {
      throw new ErroValidacao('Telefone do profissional inválido (informe DDD + número).');
    }
    return true;
  }

  /** Substitui a grade semanal, validando cada faixa e sobreposições no mesmo dia. */
  definirGrade(faixas) {
    const grade = (faixas || []).map((f) => (f instanceof DisponibilidadeSemanal ? f : new DisponibilidadeSemanal(f)));
    grade.forEach((f) => f.validar());
    for (let i = 0; i < grade.length; i += 1) {
      for (let j = i + 1; j < grade.length; j += 1) {
        if (grade[i].sobrepoe(grade[j])) {
          throw new ErroValidacao(`Há faixas sobrepostas na grade de ${NOMES_DIAS[grade[i].diaSemana]}.`);
        }
      }
    }
    this.disponibilidades = grade.sort((a, b) => a.diaSemana - b.diaSemana || a.horaInicio.localeCompare(b.horaInicio));
  }

  /** O profissional atende no intervalo informado? (RN-03) */
  atendeEm(dataISO, horaInicio, horaFim) {
    return this.disponibilidades.some((d) => d.cobre(dataISO, horaInicio, horaFim));
  }

  inativar() {
    this.ativo = false;
  }

  ativar() {
    this.ativo = true;
  }
}

module.exports = Profissional;
