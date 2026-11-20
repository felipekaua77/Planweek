/**
 * Utilitários de data e hora.
 * Datas são strings 'AAAA-MM-DD' e horários 'HH:MM' (24h — RNF-US-08).
 * Os cálculos usam UTC para não sofrer com horário de verão/fuso.
 */
const { ErroValidacao } = require('./erros');

const REGEX_DATA = /^\d{4}-\d{2}-\d{2}$/;
const REGEX_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const NOMES_DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

const pad = (n) => String(n).padStart(2, '0');

function dataValida(dataISO) {
  if (typeof dataISO !== 'string' || !REGEX_DATA.test(dataISO)) return false;
  const [a, m, d] = dataISO.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function horaValida(hora) {
  return typeof hora === 'string' && REGEX_HORA.test(hora);
}

function exigirData(dataISO, campo = 'data') {
  if (!dataValida(dataISO)) throw new ErroValidacao(`Informe uma ${campo} válida.`);
}

function exigirHora(hora, campo = 'horário') {
  if (!horaValida(hora)) throw new ErroValidacao(`Informe um ${campo} válido no formato HH:MM (24h).`);
}

/** 'HH:MM' -> minutos desde 00:00. */
function paraMinutos(hora) {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

/** minutos desde 00:00 -> 'HH:MM'. */
function deMinutos(minutos) {
  return `${pad(Math.floor(minutos / 60))}:${pad(minutos % 60)}`;
}

function somarMinutos(hora, minutos) {
  return deMinutos(paraMinutos(hora) + minutos);
}

/** 0 = domingo ... 6 = sábado. */
function diaSemana(dataISO) {
  const [a, m, d] = dataISO.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}

function adicionarDias(dataISO, dias) {
  const [a, m, d] = dataISO.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d + dias));
  return dt.toISOString().slice(0, 10);
}

/** Diferença em dias (b - a). */
function diferencaDias(a, b) {
  const [a1, m1, d1] = a.split('-').map(Number);
  const [a2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
}

/** Segunda-feira da semana da data informada. */
function inicioDaSemana(dataISO) {
  const dia = diaSemana(dataISO);
  const deslocamento = dia === 0 ? -6 : 1 - dia;
  return adicionarDias(dataISO, deslocamento);
}

/** 'AAAA-MM-DD' -> 'dd/mm/aaaa' (RNF-US-08). */
function formatarDataBR(dataISO) {
  if (!dataISO) return '';
  const [a, m, d] = dataISO.split('-');
  return `${d}/${m}/${a}`;
}

/** Intervalos [i1, f1) e [i2, f2) se sobrepõem? Horários encostados NÃO conflitam. */
function intervalosSobrepoem(inicio1, fim1, inicio2, fim2) {
  return paraMinutos(inicio1) < paraMinutos(fim2) && paraMinutos(inicio2) < paraMinutos(fim1);
}

/** Data local (AAAA-MM-DD) e hora local (HH:MM) de um objeto Date. */
function dataLocalISO(agora) {
  return `${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())}`;
}

function horaLocal(agora) {
  return `${pad(agora.getHours())}:${pad(agora.getMinutes())}`;
}

/** Carimbo de data/hora local 'AAAA-MM-DDTHH:MM:SS' (usado na auditoria). */
function dataHoraLocalISO(agora) {
  return `${dataLocalISO(agora)}T${horaLocal(agora)}:${pad(agora.getSeconds())}`;
}

module.exports = {
  NOMES_DIAS,
  dataValida,
  horaValida,
  exigirData,
  exigirHora,
  paraMinutos,
  deMinutos,
  somarMinutos,
  diaSemana,
  adicionarDias,
  diferencaDias,
  inicioDaSemana,
  formatarDataBR,
  intervalosSobrepoem,
  dataLocalISO,
  horaLocal,
  dataHoraLocalISO,
};
