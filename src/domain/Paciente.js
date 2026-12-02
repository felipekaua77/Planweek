const { ErroValidacao } = require('./erros');
const { dataValida } = require('./datas');

const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const somenteDigitos = (v) => (v == null ? '' : String(v).replace(/\D/g, ''));
const vazioParaNulo = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());

/**
 * Paciente da clínica (RF-PAC-01 a RF-PAC-04 + adequação LGPD).
 * Pacientes com histórico não são excluídos — apenas inativados ou anonimizados (RN-05 / LGPD Art. 18).
 */
class Paciente {
  constructor({
    id = null,
    nomeCompleto,
    cpf = null,
    dataNascimento = null,
    telefone,
    email = null,
    observacoes = null,
    observacoesClinicas = null,
    consentimentoLgpd = false,
    consentimentoLgpdEm = null,
    anonimizadoEm = null,
    ativo = true,
  }) {
    this.id = id;
    this.nomeCompleto = typeof nomeCompleto === 'string' ? nomeCompleto.trim().replace(/\s+/g, ' ') : nomeCompleto;
    this.cpf = somenteDigitos(cpf) || null;
    this.dataNascimento = vazioParaNulo(dataNascimento);
    this.telefone = somenteDigitos(telefone);
    this.email = vazioParaNulo(email);
    this.observacoes = vazioParaNulo(observacoes);
    this.observacoesClinicas = vazioParaNulo(observacoesClinicas);
    this.consentimentoLgpd = Boolean(consentimentoLgpd);
    this.consentimentoLgpdEm = vazioParaNulo(consentimentoLgpdEm);
    this.anonimizadoEm = vazioParaNulo(anonimizadoEm);
    this.ativo = Boolean(ativo);
  }

  /** @param {string} hojeISO data atual (AAAA-MM-DD), injetada para facilitar testes. */
  validar(hojeISO) {
    if (!this.nomeCompleto || this.nomeCompleto.length < 3 || this.nomeCompleto.length > 120) {
      throw new ErroValidacao('Informe o nome completo do paciente (entre 3 e 120 caracteres).');
    }
    if (!this.anonimizadoEm && (this.telefone.length < 10 || this.telefone.length > 11)) {
      throw new ErroValidacao('Informe um telefone válido com DDD (10 ou 11 dígitos).');
    }
    if (this.cpf && !Paciente.cpfValido(this.cpf)) {
      throw new ErroValidacao('CPF inválido. Confira os dígitos informados.');
    }
    if (this.email && (this.email.length > 150 || !REGEX_EMAIL.test(this.email))) {
      throw new ErroValidacao('E-mail inválido.');
    }
    if (this.observacoes && this.observacoes.length > 1000) {
      throw new ErroValidacao('As observações administrativas devem ter no máximo 1000 caracteres.');
    }
    if (this.observacoesClinicas && this.observacoesClinicas.length > 2000) {
      throw new ErroValidacao('As observações clínicas devem ter no máximo 2000 caracteres.');
    }
    if (this.dataNascimento) {
      if (!dataValida(this.dataNascimento)) throw new ErroValidacao('Data de nascimento inválida.');
      if (hojeISO && this.dataNascimento > hojeISO) {
        throw new ErroValidacao('A data de nascimento não pode estar no futuro.');
      }
    }
    return true;
  }

  /** Retorna representação segura conforme permissão de sigilo clínico (LGPD). */
  paraUsuario(usuario) {
    const podeVerClinico = Boolean(usuario && typeof usuario.temPermissao === 'function' && usuario.temPermissao('pacientes:clinico'));
    const dados = {
      id: this.id,
      nomeCompleto: this.nomeCompleto,
      cpf: this.cpf,
      dataNascimento: this.dataNascimento,
      telefone: this.telefone,
      email: this.email,
      observacoes: this.observacoes,
      consentimentoLgpd: this.consentimentoLgpd,
      consentimentoLgpdEm: this.consentimentoLgpdEm,
      anonimizadoEm: this.anonimizadoEm,
      ativo: this.ativo,
    };
    if (podeVerClinico) {
      dados.observacoesClinicas = this.observacoesClinicas;
    }
    return dados;
  }

  inativar() {
    this.ativo = false;
  }

  ativar() {
    this.ativo = true;
  }

  /** Validação dos dígitos verificadores do CPF. */
  static cpfValido(cpf) {
    const d = somenteDigitos(cpf);
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    const calcular = (base) => {
      let soma = 0;
      for (let i = 0; i < base; i += 1) soma += Number(d[i]) * (base + 1 - i);
      const resto = (soma * 10) % 11;
      return resto === 10 ? 0 : resto;
    };
    return calcular(9) === Number(d[9]) && calcular(10) === Number(d[10]);
  }

  /** Nome sem acentos e em minúsculas, usado na busca rápida (RNF-US-02). */
  static normalizarTexto(texto) {
    return String(texto || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }
}

module.exports = Paciente;
