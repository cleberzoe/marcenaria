// Carrega os scripts do app (feitos para o navegador) num contexto isolado do Node,
// com um App de mentira, para testar só as contas, sem tela nem banco de dados.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.join(__dirname, '..');

function carregar(cfg = {}) {
  const App = {
    cfg,
    esc: s => String(s ?? ''),
    moeda: v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
    data: iso => { if (!iso) return ''; const [a, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${a}`; },
    hoje: () => '2026-01-15',
    toast() {}, confirmar() {}, formulario() {}, ir() {}, rota() {},
    provedoresLembrete: [],
  };
  const ctx = vm.createContext({ App, URLSearchParams, location: { hash: '' }, console });
  for (const arq of ['js/orcamentos.js', 'js/financeiro.js']) {
    vm.runInContext(fs.readFileSync(path.join(RAIZ, arq), 'utf8'), ctx, { filename: arq });
  }
  return { App, Orc: vm.runInContext('Orc', ctx), Fin: vm.runInContext('Fin', ctx) };
}

module.exports = { carregar };
