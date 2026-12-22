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

  // ---- ícones de linha, no mesmo traço da barra inferior
  const ICONES = {
    backup: '<path d="M12 4v10M8 10.5l4 4 4-4"/><path d="M4.5 15v3.5a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V15"/>',
    aparencia: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor"/>',
    pedidos: '<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 4.5V3h6v1.5"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4"/>',
    empresa: '<path d="M4 10l1.5-5.5h13L20 10"/><path d="M4 10a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 13v7h13v-7M10 20v-4h4v4"/>',
    busca: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    clientes: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.6-4 3.6-6 7.5-6s6.9 2 7.5 6"/>',
    terceirizados: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 19.500c.5-3.5 3-5.5 6.5-5.500s6 2 6.5 5.5"/><path d="M15.5 5.300a3.5 3.5 0 0 1 0 6.400M18 14.600c2 .8 3.2 2.5 3.5 4.9"/>',
    auxiliares: '<path d="M4 16.500a8 8 0 0 1 16 0z"/><path d="M2.5 16.500h19M10 9V5.500h4V9"/>',
    materiais: '<path d="M12 3.5 3.5 8 12 12.5 20.5 8z"/><path d="M3.5 12 12 16.5 20.5 12M3.5 16 12 20.5 20.5 16"/>',
    fornecedores: '<path d="M2.5 6h11.500v10.500H2.500zM14 10h4l3.5 3.500v3H14z"/><circle cx="7" cy="17.5" r="2"/><circle cx="17.5" cy="17.5" r="2"/>',
    tipos: '<path d="M3.5 11.500v-8h8l9 9-8 8z"/><circle cx="8" cy="8" r="1.3"/>',
    compras: '<path d="M3 4.500h2.500l2.5 11h10l2.5-8H6.5"/><circle cx="9.5" cy="19" r="1.5"/><circle cx="16.5" cy="19" r="1.5"/>',
    modelos: '<path d="M4.5 11a7.5 7.5 0 0 1 13-4.500L20 9M20 4v5h-5"/><path d="M19.5 13a7.5 7.5 0 0 1-13 4.500L4 15M4 20v-5h5"/>',
    financeiro: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9.500v5M18 9.500v5"/>',
    despesas: '<path d="M5.5 3.500h13v17l-2.2-1.5-2.1 1.5-2.2-1.5-2.2 1.5-2.1-1.5-2.2 1.500z"/><path d="M9 8.500h6M9 12.500h6"/>',
    relatorios: '<path d="M4 4v16h16"/><path d="M8.5 16v-4M13 16V8M17.5 16v-6"/>',
    config: '<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>',
    ajuda: '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 9.700a2.5 2.5 0 1 1 3.6 2.300c-.8.4-1.1.9-1.1 1.7"/><path d="M12 16.700v.1"/>',
    sistema: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>'
  };
  const icone = k => `<span class="icone" aria-hidden="true"><svg viewBox="0 0 24 24">${ICONES[k]}</svg></span>`;

  // ---- tema (claro/escuro) e paleta; as cores estão em css/temas.css
  const PALETAS = [['azul-cristal', 'Azul Cristal'], ['oceano', 'Oceano'], ['indigo', 'Índigo'], ['grafite', 'Grafite'], ['oficina', 'Oficina']];
  const paleta = () => PALETAS.some(([k]) => k === cfg.paleta) ? cfg.paleta : PALETAS[0][0];
  const mq = matchMedia('(prefers-color-scheme: dark)');
  function aplicarTema() {
    const t = cfg.tema || 'auto', escuro = t === 'escuro' || (t === 'auto' && mq.matches),
      raiz = document.documentElement, tema = escuro ? 'escuro' : 'claro';
    raiz.dataset.tema = tema; raiz.dataset.paleta = paleta();
    const op = $(`[name=cores][value="${paleta()} ${tema}"]`); if (op) op.checked = true; // Configurações aberta quando o celular muda de tema
    try { localStorage.setItem('tema', t); localStorage.setItem('paleta', paleta()); } catch (_) {}
    $('meta[name=theme-color]').content = getComputedStyle(raiz).getPropertyValue('--bg').trim();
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
  // rótulo + controle. Número com "(R$)" no rótulo mostra o R$ dentro do campo, e o rótulo fica mais curto.
  function campo(rotulo, ctl, tipo) {
    const rs = tipo === 'number' && rotulo.includes(' (R$)');
    return `<label class="campo"><span>${rs ? rotulo.replace(' (R$)', '') : rotulo}</span>${rs ? `<span class="cp" data-u="R$">${ctl}</span>` : ctl}</label>`;
  }
  // mostra o erro logo abaixo do campo, no lugar do balão do navegador; some quando a pessoa corrige
  function errosNoCampo(form) {
    let n = 0;
    form.addEventListener('invalid', e => {
      e.preventDefault(); const t = e.target; if (form.querySelector('[aria-invalid=true]') === null) t.focus();
      if (t.getAttribute('aria-invalid')) return;
      const m = document.createElement('small'); m.className = 'erro'; m.id = 'erro-' + n++;
      m.textContent = t.validity.valueMissing ? 'Preencha este campo.' : t.validationMessage;
      t.setAttribute('aria-invalid', 'true'); t.setAttribute('aria-describedby', m.id); t.closest('.campo')?.append(m);
      t.addEventListener('input', () => { t.removeAttribute('aria-invalid'); t.removeAttribute('aria-describedby'); m.remove(); }, { once: true });
    }, true);
  }
  // campos: [{nome, rotulo, tipo: text|number|tel|date|time|textarea|select|checkbox|secao|atalho, opcoes:[[valor,texto]], obrig,
  //           mostrarSe:'nomeDoCheckbox', ocultarSe:'nomeDoCheckbox', grupo:true (destaque), valor (atalho)}]
  // devolve um objeto com os valores, null se cancelar, ou {...valores, __atalho:'x'} se tocou num atalho
  function formulario(titulo, campos, v = {}) {
    return new Promise(res => {
      const linhas = campos.map(c => {
        const val = v[c.nome] ?? c.padrao ?? '';
        let h;
        if (c.tipo === 'secao') h = `<p class="secao"><b>${esc(c.rotulo)}</b></p>`;
        else if (c.tipo === 'atalho') h = `<button type="button" data-atalho="${esc(c.valor)}" class="btn sec">${esc(c.rotulo)}</button>`;
        else if (c.tipo === 'checkbox') h = `<label class="chk"><input type="checkbox" name="${c.nome}" ${val ? 'checked' : ''}> ${esc(c.rotulo)}</label>`;
        else {
          let ctl;
          if (c.tipo === 'select') ctl = `<select name="${c.nome}">${c.opcoes.map(o => `<option value="${esc(o[0])}" ${String(o[0]) === String(val) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
          else if (c.tipo === 'textarea') ctl = `<textarea name="${c.nome}" rows="3">${esc(val)}</textarea>`;
          else ctl = `<input name="${c.nome}" type="${c.tipo || 'text'}" value="${esc(val)}" ${c.tipo === 'number' ? 'step="any" inputmode="decimal"' : ''} ${c.obrig ? 'required' : ''}>`;
          h = campo(esc(c.rotulo), ctl, c.tipo);
        }
        const se = c.mostrarSe || c.ocultarSe;
        return se || c.grupo ? `<div class="${c.grupo ? 'grupo' : ''}" ${se ? `data-se="${se}" data-inv="${c.ocultarSe ? 1 : 0}"${c.eq ? ` data-eq="${esc(c.eq)}"` : ''}` : ''}>${h}</div>` : h;
      }).join('');
      const d = dialogo(`<form method="dialog"><h2>${esc(titulo)}</h2>${linhas}<div class="acoes"><button type="button" data-x class="btn sec">Cancelar</button><button value="s" class="btn">Salvar</button></div></form>`);
      errosNoCampo(d.querySelector('form'));
      // mostrarSe: checkbox marcado, ou (com eq) select com um dos valores; só aparece se o campo de que depende também estiver visível
      const atualiza = () => d.querySelectorAll('[data-se]').forEach(w => {
        const k = d.querySelector(`[name="${w.dataset.se}"]`); if (!k) { w.hidden = false; return; }
        const kw = k.closest('[data-se]'), pai = !kw || !kw.hidden;
        const on = pai && (w.dataset.eq !== undefined ? w.dataset.eq.split(',').includes(k.value) : k.checked);
        w.hidden = w.dataset.inv === '1' ? on : !on;
      });
      d.querySelectorAll('input[type=checkbox],select').forEach(k => k.addEventListener('change', atualiza)); atualiza();
      d.querySelector('[data-x]').onclick = () => d.close('n');
      d.querySelectorAll('[data-atalho]').forEach(b => b.onclick = () => d.close('atalho:' + b.dataset.atalho));
      d.onclose = () => {
        const rv = d.returnValue;
        if (rv !== 's' && !rv.startsWith('atalho:')) return res(null);
        const fd = new FormData(d.querySelector('form')), o = {};
        campos.forEach(c => {
          if (c.tipo === 'secao' || c.tipo === 'atalho') return;
          const x = fd.get(c.nome);
          o[c.nome] = c.tipo === 'checkbox' ? x !== null : c.tipo === 'number' ? (x === '' || x === null ? null : Number(x)) : (x || '').trim();
        });
        if (rv !== 's') o.__atalho = rv.slice(7);
        res(o);
      };
    });
  }

  // ---- fotos: escolhe da galeria ou câmera, reduz (lado maior 1280 px, JPEG) e devolve data URLs para guardar no aparelho
  function reduzir(arq, max = 1280) {
    return new Promise((ok, erro) => {
      const url = URL.createObjectURL(arq), img = new Image();
      img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.72)); };
      img.onerror = () => { URL.revokeObjectURL(url); erro(new Error('Não foi possível ler a imagem.')); };
      img.src = url;
    });
  }
  function escolherFotos(varias = true) {
    return new Promise(res => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.multiple = varias; i.style.display = 'none';
      i.onchange = async () => { const l = []; for (const f of i.files) { try { l.push(await reduzir(f)); } catch (e) { toast(e.message); } } i.remove(); res(l); };
      i.addEventListener('cancel', () => { i.remove(); res([]); });
      document.body.appendChild(i); i.click();
    });
  }
  // miniaturas; com "rem" cada foto ganha um botão de remover (data-fdel=índice). Tocar na foto abre em tela cheia (data-fver).
  const galeria = (fotos, rem) => (fotos || []).length ? `<div class="fotos">${fotos.map((f, i) => `<span class="foto"><img src="${f}" alt="Foto ${i + 1}" data-fver="${i}" loading="lazy">${rem ? `<button value="fdel:${i}" aria-label="Remover foto ${i + 1}">×</button>` : ''}</span>`).join('')}</div>` : '';
  function verFoto(src) { return dialogo(`<form method="dialog"><img src="${src}" alt="" style="width:100%;border-radius:8px"><button class="btn sec" value="">Fechar</button></form>`); }
  // linhas tocáveis (div/span com role="button") respondem a Enter e Espaço como um botão de verdade
  document.addEventListener('keydown', e => { const t = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && t.getAttribute?.('role') === 'button' && !/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) { e.preventDefault(); t.click(); } });
  document.addEventListener('click', e => { const im = e.target.closest('img[data-fver]'); if (im && !im.closest('#dlg')) verFoto(im.src); });

  // ---- período (financeiro e relatórios): por mês (padrão = mês atual), por ano ou entre duas datas
  const ultimo = (a, m) => new Date(a, m, 0).getDate();
  const novoPeriodo = () => { const h = hoje(); return { modo: 'mes', mes: h.slice(0, 7), ano: h.slice(0, 4), ini: h.slice(0, 8) + '01', fim: h }; };
  function intervalo(p) {
    if (p.modo === 'ano') return { ini: p.ano + '-01-01', fim: p.ano + '-12-31', rotulo: 'Ano de ' + p.ano };
    if (p.modo === 'datas') { const [i, f] = [p.ini, p.fim].sort(); return { ini: i, fim: f, rotulo: `${data(i)} a ${data(f)}` }; }
    const [a, m] = p.mes.split('-').map(Number);
    return { ini: p.mes + '-01', fim: `${p.mes}-${String(ultimo(a, m)).padStart(2, '0')}`, rotulo: new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) };
  }
  const seletorPeriodo = p => `<div class="card periodo no-print"><div class="chips">${[['mes', 'Mês'], ['ano', 'Ano'], ['datas', 'Entre datas']].map(([k, t]) => `<button type="button" class="chip ${p.modo === k ? 'on' : ''}" data-pmodo="${k}">${t}</button>`).join('')}</div>
<div class="pctl">${p.modo === 'mes' ? `<button type="button" data-pnav="-1" aria-label="Mês anterior">‹</button><input type="month" data-pk="mes" value="${p.mes}" aria-label="Mês"><button type="button" data-pnav="1" aria-label="Próximo mês">›</button>`
    : p.modo === 'ano' ? `<button type="button" data-pnav="-1" aria-label="Ano anterior">‹</button><input type="number" inputmode="numeric" data-pk="ano" value="${p.ano}" min="2000" max="2100" aria-label="Ano"><button type="button" data-pnav="1" aria-label="Próximo ano">›</button>`
    : `<label class="campo"><span>De</span><input type="date" data-pk="ini" value="${p.ini}"></label><label class="campo"><span>Até</span><input type="date" data-pk="fim" value="${p.fim}"></label>`}</div>
${p.modo !== 'mes' || p.mes !== hoje().slice(0, 7) ? '<button type="button" class="btn mini sec" data-phoje>Voltar ao mês atual</button>' : ''}</div>`;
  // liga os controles do seletor dentro de "el"; chama aoMudar() quando o período muda
  function ligarPeriodo(el, p, aoMudar) {
    const box = el.querySelector('.periodo'); if (!box) return;
    box.addEventListener('click', e => {
      const t = e.target, mo = t.closest('[data-pmodo]'), nv = t.closest('[data-pnav]');
      if (mo) { p.modo = mo.dataset.pmodo; return aoMudar(); }
      if (t.closest('[data-phoje]')) { Object.assign(p, novoPeriodo()); return aoMudar(); }
      if (nv) { const n = +nv.dataset.pnav; if (p.modo === 'ano') p.ano = String(+p.ano + n); else { const [a, m] = p.mes.split('-').map(Number), d = new Date(a, m - 1 + n, 1); p.mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; } return aoMudar(); }
    });
    box.addEventListener('change', e => { const k = e.target.dataset.pk; if (!k || !e.target.value) return; p[k] = e.target.value; aoMudar(); });
  }

  // ---- navegação (rotas por hash: #/clientes)
  const rotas = {}, provedoresLembrete = [], blocosInicio = [];
  const rota = (caminho, def) => rotas[caminho] = def;
  const NAV = ['inicio', 'orcamentos', 'servicos', 'agenda', 'financeiro'];
  const MENU = [
    ['Cadastros', [['clientes', 'Clientes', 3], ['terceirizados', 'Terceirizados', 3], ['auxiliares', 'Auxiliares', 3], ['materiais', 'Materiais e cotações', 3], ['fornecedores', 'Fornecedores', 3], ['tipos', 'Tipos de serviço', 3]]],
    ['Compras', [['compras', 'Compras de materiais', 7]]],
    ['Pedidos', [['modelos', 'Pedidos recorrentes', 4]]],
    ['Financeiro e relatórios', [['financeiro', 'Financeiro', 6], ['despesas', 'Despesas', 6], ['relatorios', 'Relatórios (analítico e sintético)', 6]]],
    ['Sistema', [['config', 'Configurações', 2], ['ajuda', 'Ajuda: como usar o sistema', 2]]]
  ];
  const TITULOS = { orcamentos: ['Pedidos', 4], servicos: ['Serviços', 5], agenda: ['Agenda', 5] };
  MENU.forEach(([, itens]) => itens.forEach(([c, t, e]) => TITULOS[c] = [t, e]));

  // botão voltar no topo: aparece em toda tela que não é uma das abas do menu inferior
  const ABAS = ['inicio', 'orcamentos', 'servicos', 'agenda', 'financeiro', 'mais'];
  // profundidade de cada tela no histórico do app, guardada em history.state.p (1 = primeira tela aberta).
  // O Voltar só usa history.back() quando há uma tela do app antes desta; senão sairia do sistema.
  // Ao trocar o endereço com replaceState, passe history.state para não perder a profundidade.
  let prof = 0, paiAtual = 'mais', telaAtual = null;
  function voltar() {
    if (prof > 1) history.back();
    else location.hash = '#/' + paiAtual; // abriu direto nesta tela (ou já voltou até a primeira): vai para a tela de origem
  }
  async function ir() {
    const c = location.hash.replace(/^#\//, '').split('?')[0] || 'inicio';
    const r = rotas[c] || rotas.inicio, ativa = r.nav || (rotas[c] ? c : 'inicio');
    const p = history.state?.p;
    if (typeof p === 'number') prof = p; else { prof++; try { history.replaceState({ ...(history.state || {}), p: prof }, ''); } catch (_) {} }
    $('#titulo').textContent = r.titulo;
    const aba = ABAS.includes(c) || !rotas[c];
    $('#voltar').hidden = aba; paiAtual = r.voltar || (r.nav && r.nav !== 'mais' ? r.nav : 'mais');
    const item = NAV.includes(ativa) ? ativa : 'mais';
    $('.nav').style.setProperty('--i', ABAS.indexOf(item)); // posição da pílula
    document.querySelectorAll('.nav a').forEach(a => { const on = a.dataset.r === item; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const el = $('#tela'); el.innerHTML = '';
    el.onclick = el.onchange = el.oninput = el.onkeydown = null; // cada tela liga os seus; sem isto, o da tela anterior continuaria ativo (ex.: Agenda abria "Nova visita" em Serviços)
    try { await r.render(el); } catch (e) { el.innerHTML = `<div class="alerta">Não foi possível abrir esta tela: ${esc(e.message || e)}</div>`; console.error(e); }
    window.scrollTo(0, 0);
    if (telaAtual !== null && telaAtual !== location.hash && !matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate?.({ opacity: [0, 1] }, { duration: 200, easing: 'ease-out' });
    telaAtual = location.hash;
  }

  function rotasBase() {
    Object.entries(TITULOS).forEach(([c, [titulo, etapa]]) => {
      if (!rotas[c]) rota(c, { titulo, pendente: etapa, render: el => el.innerHTML = `<div class="vazio"><h2>${titulo}</h2><p>Esta tela será entregue na Etapa ${etapa}.</p></div>` });
    });
    // a ajuda é uma página separada (ajuda.html); replace evita voltar para cá com o botão Voltar
    rota('ajuda', { titulo: 'Ajuda', render: () => location.replace('ajuda.html') });
    rota('mais', { titulo: 'Mais', render: el => el.innerHTML = MENU.map(([grupo, itens]) =>
      `<div class="card"><h2>${grupo}</h2>${itens.map(([c, t]) => `<a class="linha" href="#/${c}"><span class="com-icone">${icone(c)}${t}${rotas[c].pendente ? `<small>Etapa ${rotas[c].pendente}</small>` : ''}</span><span>›</span></a>`).join('')}</div>`).join('') });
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
      const blocos = (await Promise.all(blocosInicio.map(f => f().catch(() => '')))).join('');
      const nomeEmp = (cfg.empresaNome || '').trim(), logo = cfg.empresaLogo;
      const marca = nomeEmp || logo
        ? `<div class="card marca">${logo ? `<img class="logo-emp" src="${logo}" alt="Logotipo">` : ''}<div><div class="marca-nome">${esc(nomeEmp || 'Minha marcenaria')}</div>${cfg.empresaTel ? `<div class="marca-tel">${esc(cfg.empresaTel)}</div>` : ''}</div></div>`
        : '<a class="alerta" style="display:block;text-decoration:none" href="#/config">Cadastre o nome e o logotipo da sua empresa em Configurações → Dados da empresa.</a>';
      // um painel só, com uma linha tocável por lembrete; atrasos (urgente) primeiro e em vermelho
      itens.sort((a, b) => !!b.urgente - !!a.urgente);
      el.innerHTML = marca + (itens.length
        ? `<div class="card lembretes"><h2>Lembretes</h2>${itens.map(i => i.href
            ? `<a class="linha${i.urgente ? ' urg' : ''}" href="${i.href}"><span>${esc(i.texto)}</span><span aria-hidden="true">›</span></a>`
            : `<div class="linha${i.urgente ? ' urg' : ''}"><span>${esc(i.texto)}</span></div>`).join('')}</div>`
        : `<div class="card vazio">Nenhum lembrete por enquanto.</div>`) + blocos;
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
      pedirPersistencia(); registrarSW(); rotasBase(); $('#voltar').onclick = voltar;
      addEventListener('hashchange', ir); ir();
    } catch (e) {
      $('#tela').innerHTML = `<div class="alerta">Não foi possível abrir o banco de dados do aparelho: ${esc(e.message || e)}</div>`;
    }
  }
  return { PALETAS, paleta, icone, campo, $, esc, moeda, data, dataHora, hoje, diasDesde, get cfg() { return cfg; }, setCfg, carregarCfg, aplicarTema,
    escolherFotos, galeria, verFoto, novoPeriodo, intervalo, seletorPeriodo, ligarPeriodo, toast, dialogo, confirmar, formulario, rota, ir, provedoresLembrete, blocosInicio, pedirPersistencia, iniciar };
})();
