// Núcleo: utilitários, tema, diálogos, navegação e inicialização.
const App = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const moeda = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const data = iso => { if (!iso) return ''; const [a, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${a}`; };
  const dataHora = iso => iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca';
  const hoje = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const diasDesde = iso => iso ? Math.floor((Date.now() - new Date(iso)) / 864e5) : Infinity;

  // ---- configurações (cache em memória + IndexedDB)
  const cfg = {};
  const carregarCfg = async () => (await DB.todos('configuracoes')).forEach(r => cfg[r.chave] = r.valor);
  const setCfg = (k, v) => { cfg[k] = v; return DB.salvar('configuracoes', { chave: k, valor: v }); };

  // ---- tema
  const mq = matchMedia('(prefers-color-scheme: dark)');
  function aplicarTema() {
    const t = cfg.tema || 'auto', escuro = t === 'escuro' || (t === 'auto' && mq.matches);
    document.documentElement.dataset.tema = escuro ? 'escuro' : 'claro';
    try { localStorage.setItem('tema', t); } catch (_) {}
    $('meta[name=theme-color]').content = escuro ? '#1B2622' : '#2F5D50';
  }

  // ---- avisos e diálogos
  let _t;
  function toast(msg) { const e = $('#toast'); e.textContent = msg; e.classList.add('show'); clearTimeout(_t); _t = setTimeout(() => e.classList.remove('show'), 3200); }
  function dialogo(html) { const d = $('#dlg'); d.innerHTML = html; d.returnValue = ''; d.onclose = null; d.showModal(); return d; }
  function confirmar(msg, ok = 'Confirmar', perigo = false) {
    return new Promise(res => {
      const d = dialogo(`<form method="dialog"><p>${esc(msg)}</p><div class="acoes"><button value="n" class="btn sec">Cancelar</button><button value="s" class="btn ${perigo ? 'perigo' : ''}">${esc(ok)}</button></div></form>`);
      d.onclose = () => res(d.returnValue === 's');
    });
  }
  // campos: [{nome, rotulo, tipo: text|number|tel|date|time|textarea|select|checkbox, opcoes:[[valor,texto]], obrig}]
  // devolve um objeto com os valores, ou null se cancelar
  function formulario(titulo, campos, v = {}) {
    return new Promise(res => {
      const linhas = campos.map(c => {
        const val = v[c.nome] ?? c.padrao ?? '';
        if (c.tipo === 'checkbox') return `<label class="chk"><input type="checkbox" name="${c.nome}" ${val ? 'checked' : ''}> ${esc(c.rotulo)}</label>`;
        let ctl;
        if (c.tipo === 'select') ctl = `<select name="${c.nome}">${c.opcoes.map(o => `<option value="${esc(o[0])}" ${String(o[0]) === String(val) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
        else if (c.tipo === 'textarea') ctl = `<textarea name="${c.nome}" rows="3">${esc(val)}</textarea>`;
        else ctl = `<input name="${c.nome}" type="${c.tipo || 'text'}" value="${esc(val)}" ${c.tipo === 'number' ? 'step="any" inputmode="decimal"' : ''} ${c.obrig ? 'required' : ''}>`;
        return `<label class="campo"><span>${esc(c.rotulo)}</span>${ctl}</label>`;
      }).join('');
      const d = dialogo(`<form method="dialog"><h2>${esc(titulo)}</h2>${linhas}<div class="acoes"><button value="n" formnovalidate class="btn sec">Cancelar</button><button value="s" class="btn">Salvar</button></div></form>`);
      d.onclose = () => {
        if (d.returnValue !== 's') return res(null);
        const fd = new FormData(d.querySelector('form')), o = {};
        campos.forEach(c => {
          const x = fd.get(c.nome);
          o[c.nome] = c.tipo === 'checkbox' ? x !== null : c.tipo === 'number' ? (x === '' ? null : Number(x)) : (x || '').trim();
        });
        res(o);
      };
    });
  }

  // ---- navegação (rotas por hash: #/clientes)
  const rotas = {}, provedoresLembrete = [];
  const rota = (caminho, def) => rotas[caminho] = def;
  const NAV = ['inicio', 'orcamentos', 'servicos', 'agenda'];
  const MENU = [
    ['Cadastros', [['clientes', 'Clientes', 3], ['executores', 'Auxiliares e terceiros', 3], ['materiais', 'Materiais e cotações', 3], ['tipos', 'Tipos de serviço', 3]]],
    ['Orçamentos', [['modelos', 'Orçamentos recorrentes', 4]]],
    ['Financeiro e relatórios', [['financeiro', 'Financeiro', 6], ['relatorios', 'Relatórios mensais', 6]]],
    ['Sistema', [['config', 'Configurações', 2]]]
  ];
  const TITULOS = { orcamentos: ['Orçamentos', 4], servicos: ['Serviços', 5], agenda: ['Agenda', 5] };
  MENU.forEach(([, itens]) => itens.forEach(([c, t, e]) => TITULOS[c] = [t, e]));

  async function ir() {
    const c = location.hash.replace(/^#\//, '').split('?')[0] || 'inicio';
    const r = rotas[c] || rotas.inicio, ativa = r.nav || (rotas[c] ? c : 'inicio');
    $('#titulo').textContent = r.titulo;
    document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.r === (NAV.includes(ativa) ? ativa : 'mais')));
    const el = $('#tela'); el.innerHTML = '';
    try { await r.render(el); } catch (e) { el.innerHTML = `<div class="alerta">Não foi possível abrir esta tela: ${esc(e.message || e)}</div>`; console.error(e); }
    window.scrollTo(0, 0);
  }

  function rotasBase() {
    Object.entries(TITULOS).forEach(([c, [titulo, etapa]]) => {
      if (!rotas[c]) rota(c, { titulo, pendente: etapa, render: el => el.innerHTML = `<div class="vazio"><h2>${titulo}</h2><p>Esta tela será entregue na Etapa ${etapa}.</p></div>` });
    });
    rota('mais', { titulo: 'Mais', render: el => el.innerHTML = MENU.map(([grupo, itens]) =>
      `<div class="card"><h2>${grupo}</h2>${itens.map(([c, t]) => `<a class="linha" href="#/${c}"><span>${t}${rotas[c].pendente ? `<small>Etapa ${rotas[c].pendente}</small>` : ''}</span><span>›</span></a>`).join('')}</div>`).join('') });
  }

  // ---- tela inicial: avisos vindos de "provedores" (cada módulo pode registrar o seu)
  provedoresLembrete.push(async () => {
    const dias = diasDesde(cfg.ultimoBackup);
    if (dias > (cfg.avisoBackupDias || 15))
      return [{ texto: cfg.ultimoBackup ? `Seu último backup foi há ${dias} dias.` : 'Você ainda não fez nenhum backup.', href: '#/config', acao: 'Fazer backup agora' }];
    return [];
  });
  rota('inicio', {
    titulo: 'Início',
    render: async el => {
      const itens = (await Promise.all(provedoresLembrete.map(f => f().catch(() => [])))).flat();
      el.innerHTML = (itens.length
        ? itens.map(i => `<div class="alerta">${esc(i.texto)}${i.href ? ` <a href="${i.href}">${esc(i.acao || 'Abrir')}</a>` : ''}</div>`).join('')
        : `<div class="card vazio">Nenhum lembrete por enquanto.</div>`) +
        `<div class="card"><h2>Atalhos</h2><a class="btn" href="#/orcamentos">Orçamentos</a><a class="btn sec" href="#/agenda">Agenda de visitas</a></div>`;
    }
  });

  // ---- inicialização
  async function pedirPersistencia() { try { return navigator.storage?.persist ? await navigator.storage.persist() : false; } catch (_) { return false; } }
  function registrarSW() {
    if (!('serviceWorker' in navigator)) return;
    const tinha = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (tinha) { toast('Sistema atualizado. Recarregando…'); setTimeout(() => location.reload(), 900); } });
    navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e));
  }
  async function iniciar() {
    try {
      await DB.semear(); await carregarCfg(); aplicarTema();
      mq.addEventListener('change', aplicarTema);
      pedirPersistencia(); registrarSW(); rotasBase();
      addEventListener('hashchange', ir); ir();
    } catch (e) {
      $('#tela').innerHTML = `<div class="alerta">Não foi possível abrir o banco de dados do aparelho: ${esc(e.message || e)}</div>`;
    }
  }
  return { $, esc, moeda, data, dataHora, hoje, diasDesde, get cfg() { return cfg; }, setCfg, carregarCfg, aplicarTema,
    toast, dialogo, confirmar, formulario, rota, ir, provedoresLembrete, pedirPersistencia, iniciar };
})();
