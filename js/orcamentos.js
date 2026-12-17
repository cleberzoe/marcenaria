// Etapa 4: orçamentos, modelos recorrentes e orçamento simplificado para o cliente.
const Orc = (() => {
  const { esc, moeda, data, toast, confirmar, formulario, hoje } = App;
  const STATUS = { rascunho: 'Rascunho', enviado: 'Enviado ao cliente', aprovado: 'Aprovado pelo cliente', recusado: 'Recusado', expirado: 'Expirado' };
  const STT = { na: 'Não se aplica', pendente: 'Ainda não enviado ao terceirizado', enviado: 'Enviado ao terceirizado', aprovado: 'Aprovado pelo terceirizado', recusado: 'Recusado pelo terceirizado' };
  const FORN = { marceneiro: 'Marceneiro (eu compro)', cliente: 'Cliente (ele compra)', na: 'Não se aplica' };
  const NUM = ['clienteId', 'ajusteSinal', 'garantiaDias', 'ajusteValor'];
  const soma = a => a.reduce((s, x) => s + x, 0);
  const porNome = (a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR');
  const idDe = () => +new URLSearchParams(location.hash.split('?')[1] || '').get('id') || null;
  const addDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const addPeriodo = (iso, q, u) => {
    if (u === 'dias') return addDias(iso, q);
    const d = new Date(iso + 'T12:00:00'), dia = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + (u === 'anos' ? 12 * q : q));
    d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return d.toISOString().slice(0, 10);
  };
  const novo = () => ({ data: hoje(), validade: addDias(hoje(), App.cfg.validadeDias || 30), status: 'rascunho', fornecedor: 'marceneiro',
    garantiaDias: App.cfg.garantiaDias ?? null, ajusteSinal: -1, ajusteModo: 'valor', ajusteValor: null, condicoes: '', obs: '', descricao: '' });

  // Totais e repasses. exMap = {id: executor}. Materiais só entram no total se o marceneiro os fornece.
  function calcular(o, ats, mats, exMap = {}) {
    const mo = soma(ats.map(a => +a.valor || 0)), matTot = soma(mats.map(m => (+m.qtd || 0) * (+m.preco || 0)));
    const mat = o.fornecedor === 'marceneiro' ? matTot : 0, base = mo + mat;
    const aj = (o.ajusteSinal == 1 ? 1 : -1) * (o.ajusteModo === 'pct' ? base * (+o.ajusteValor || 0) / 100 : (+o.ajusteValor || 0));
    const rep = ats.map(a => {
      const ex = exMap[a.executorId]; if (!ex || ex.tipo === 'dono') return 0;
      const parte = mo ? (+a.valor || 0) / mo : 1 / ats.length;
      const baseA = (+a.valor || 0) + (App.cfg.basePerc === 'servicoMaterial' ? mat * parte : 0);
      if (a.repasseTipo === 'fixo') return +a.repasseValor || 0;
      if (a.repasseTipo === 'pct') return baseA * (+a.repasseValor || 0) / 100;
      return ex.tipo === 'terceiro' ? baseA * (App.cfg.percTerceiro || 0) / 100 : 0;
    });
    const repTerc = soma(rep.filter((_, i) => exMap[ats[i].executorId]?.tipo === 'terceiro'));
    return { mo, mat, matTot, aj, total: base + aj, rep, repTotal: soma(rep), repTerc, repAux: soma(rep) - repTerc };
  }
  async function carregar(id) {
    const ord = (a, b) => a.id - b.id;
    return { o: await DB.obter('orcamentos', id), ats: (await DB.porIndice('orcamentoAtividades', 'orcamentoId', id)).sort(ord), mats: (await DB.porIndice('orcamentoMateriais', 'orcamentoId', id)).sort(ord) };
  }
  async function proximoNumero() {
    const ym = hoje().slice(0, 4) + hoje().slice(5, 7), c = (await DB.obter('contadores', ym)) || { chave: ym, n: 0 };
    c.n++; await DB.salvar('contadores', c); return `${ym}-${String(c.n).padStart(3, '0')}`;
  }
  let fila = Promise.resolve(); // grava uma vez por vez
  const salvar = st => fila = fila.then(async () => {
    const o = st.o; if (!o.clienteId) return false;
    if (!o.numero) o.numero = await proximoNumero();
    o.id = await DB.salvar('orcamentos', o);
    for (const [store, lista] of [['orcamentoAtividades', st.ats], ['orcamentoMateriais', st.mats]]) {
      for (const e of await DB.porIndice(store, 'orcamentoId', o.id)) if (!lista.some(x => x.id === e.id)) await DB.excluir(store, e.id);
      for (const x of lista) { x.orcamentoId = o.id; x.id = await DB.salvar(store, x); }
    }
    return true;
  }).catch(e => { toast('Erro ao salvar: ' + e.message); return false; });
  async function criar(base, ats, mats) { // novo rascunho a partir de outro orçamento/modelo
    const o = { ...base, data: hoje(), validade: addDias(hoje(), App.cfg.validadeDias || 30), status: 'rascunho' }; delete o.id; delete o.servicoId;
    o.numero = await proximoNumero(); o.id = await DB.salvar('orcamentos', o);
    for (const a of ats) { const x = { ...a, orcamentoId: o.id }; delete x.id; if (x.statusTerceiro && x.statusTerceiro !== 'na') x.statusTerceiro = 'pendente'; await DB.salvar('orcamentoAtividades', x); }
    for (const m of mats) { const x = { ...m, orcamentoId: o.id }; delete x.id; await DB.salvar('orcamentoMateriais', x); }
    return o.id;
  }
  async function expirar() {
    for (const o of await DB.todos('orcamentos')) if (o.status === 'enviado' && o.validade && o.validade < hoje()) { o.status = 'expirado'; await DB.salvar('orcamentos', o); }
  }
  async function garantirMaterial(m) { // liga o item ao catálogo (cria se não existir)
    if (m.materialId) return m.materialId;
    let c = (await DB.todos('materiais')).find(x => x.nome.toLowerCase() === m.item.toLowerCase());
    if (!c) { c = { nome: m.item, unidade: m.unidade, ultimoPreco: null }; c.id = await DB.salvar('materiais', c); }
    return m.materialId = c.id;
  }

  // Formulário do serviço (atividade). Só mostra os dados de repasse depois de marcar “executado por terceirizado”.
  async function formAtividade(a, servico) {
    const tipos = await DB.todos('tiposServico'); let ini = null;
    for (;;) {
      const exl = await DB.todos('executores'), exMap = Object.fromEntries(exl.map(e => [e.id, e]));
      const eA = a ? exMap[a.executorId] : null, terc0 = eA?.tipo === 'terceiro';
      const v = ini || { ...(a || {}), terceirizado: terc0, executorId: terc0 ? 1 : (a?.executorId || 1), terceiroId: terc0 ? a.executorId : '',
        valorAux: !terc0 && eA?.tipo === 'auxiliar' && a.repasseTipo === 'fixo' ? a.repasseValor : null, repasseTipo: terc0 ? a.repasseTipo : 'padrao', repasseValor: terc0 ? a.repasseValor : null };
      const aux = exl.filter(e => (e.tipo === 'dono' || e.tipo === 'auxiliar') && (e.ativo || e.id == v.executorId)).map(e => [e.id, e.nome + (e.tipo === 'auxiliar' ? ' (auxiliar)' : '')]);
      const ter = exl.filter(e => e.tipo === 'terceiro' && (e.ativo || e.id == v.terceiroId)).sort(porNome).map(e => [e.id, e.nome]);
      const T = { mostrarSe: 'terceirizado', grupo: true };
      const r = await formulario(a ? 'Editar serviço' : 'Novo serviço', [
        { nome: 'descricao', rotulo: 'Descrição do serviço', obrig: true },
        { nome: 'tipoServicoId', rotulo: 'Tipo', tipo: 'select', opcoes: tipos.map(t => [t.id, t.nome]) },
        { nome: 'valor', rotulo: 'Valor cobrado do cliente (mão de obra, R$)', tipo: 'number', obrig: true },
        ...(servico ? [{ nome: 'prazo', rotulo: 'Prazo', tipo: 'date' }, { nome: 'status', rotulo: 'Situação', tipo: 'select', opcoes: [['pendente', 'Pendente'], ['andamento', 'Em andamento'], ['concluida', 'Concluída']], padrao: 'pendente' }] : []),
        { nome: 'terceirizado', rotulo: 'Este serviço será executado por TERCEIRIZADO', tipo: 'checkbox' },
        { nome: 'executorId', rotulo: 'Quem executa', tipo: 'select', opcoes: aux, ocultarSe: 'terceirizado' },
        { nome: 'valorAux', rotulo: 'Valor combinado com o auxiliar (R$, opcional)', tipo: 'number', ocultarSe: 'terceirizado' },
        { tipo: 'secao', rotulo: 'TERCEIRIZADO: dados do executor e do repasse', ...T },
        { nome: 'terceiroId', rotulo: 'Terceirizado', tipo: 'select', opcoes: [['', '— escolha o terceirizado —'], ...ter], ...T },
        { tipo: 'atalho', valor: 'novoTerc', rotulo: '+ Cadastrar novo terceirizado', ...T },
        { nome: 'repasseTipo', rotulo: 'Repasse ao terceirizado', tipo: 'select', opcoes: [['padrao', 'Percentual padrão do sistema'], ['pct', 'Outro percentual (%)'], ['fixo', 'Valor fixo (R$)']], padrao: 'padrao', ...T },
        { nome: 'repasseValor', rotulo: 'Percentual ou valor (só se não for o padrão)', tipo: 'number', ...T },
        { nome: 'statusTerceiro', rotulo: 'Situação com o terceirizado', tipo: 'select', opcoes: Object.entries(STT).filter(([k]) => k !== 'na'), padrao: 'pendente', ...T }], v);
      if (!r) return null;
      if (r.__atalho) { const n = await Cad.novoTerceirizado(); delete r.__atalho; ini = { ...r, terceirizado: true, terceiroId: n ? n.id : r.terceiroId }; continue; }
      const terc = r.terceirizado, eid = terc ? Number(r.terceiroId) : Number(r.executorId);
      if (terc && !eid) { toast('Escolha o terceirizado ou cadastre um novo.'); ini = r; continue; }
      const o = { ...(a || {}), descricao: r.descricao, tipoServicoId: Number(r.tipoServicoId), valor: r.valor, executorId: eid };
      if (servico) { o.prazo = r.prazo || null; o.status = r.status; }
      if (terc) { o.repasseTipo = r.repasseTipo; o.repasseValor = r.repasseTipo === 'padrao' ? null : r.repasseValor; o.statusTerceiro = r.statusTerceiro || 'pendente'; }
      else { o.statusTerceiro = 'na'; const aq = exMap[eid]?.tipo === 'auxiliar' && r.valorAux > 0; o.repasseTipo = aq ? 'fixo' : 'padrao'; o.repasseValor = aq ? r.valorAux : null; }
      return o;
    }
  }

  // ---------- lista
  let filtro = '';
  async function lista(el) {
    await expirar();
    const [os, cs, ats, mats] = await Promise.all(['orcamentos', 'clientes', 'orcamentoAtividades', 'orcamentoMateriais'].map(s => DB.todos(s)));
    const nome = Object.fromEntries(cs.map(c => [c.id, c.nome]));
    const l = os.filter(o => !filtro || o.status === filtro).sort((a, b) => b.numero.localeCompare(a.numero));
    el.innerHTML = `<a class="btn" href="#/orcamento">Novo orçamento</a>
      <select id="fil" style="margin-top:12px"><option value="">Todas as situações</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${filtro === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <div class="card" style="margin-top:12px">${l.map(o => { const c = calcular(o, ats.filter(a => a.orcamentoId === o.id), mats.filter(m => m.orcamentoId === o.id));
        return `<a class="linha" href="#/orcamento?id=${o.id}"><span>${o.numero} · ${esc(nome[o.clienteId] || '?')}<small>${esc(o.descricao || '')} · ${STATUS[o.status]}${o.validade ? ' · até ' + data(o.validade) : ''}</small></span><b>${moeda(c.total)}</b></a>`; }).join('')
        || `<div class="vazio">${os.length ? 'Nenhum orçamento nesta situação.' : 'Nenhum orçamento ainda. Toque em “Novo orçamento”.'}</div>`}</div>`;
    el.querySelector('#fil').onchange = e => { filtro = e.target.value; lista(el); };
  }

  // ---------- editor
  async function editor(el) {
    const id = idDe();
    const [clientes, tipos, exs] = await Promise.all([DB.todos('clientes'), DB.todos('tiposServico'), DB.todos('executores')]);
    clientes.sort(porNome);
    const st = id ? await carregar(id) : { o: novo(), ats: [], mats: [] };
    if (!st.o) return el.innerHTML = '<div class="alerta">Orçamento não encontrado.</div>';
    const exMap = Object.fromEntries(exs.map(e => [e.id, e])), tNome = Object.fromEntries(tipos.map(t => [t.id, t.nome]));
    const opt = (ops, at) => ops.map(([v, t]) => `<option value="${esc(v)}" ${String(at ?? '') === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('');
    const sel = (k, ops) => `<select data-k="${k}">${opt(ops, st.o[k])}</select>`;
    const inp = (k, r, t = 'text') => `<label class="campo"><span>${r}</span><input data-k="${k}" type="${t}" ${t === 'number' ? 'step="any" inputmode="decimal"' : ''} value="${esc(st.o[k] ?? '')}"></label>`;
    const ta = (k, r) => `<label class="campo"><span>${r}</span><textarea data-k="${k}" rows="3">${esc(st.o[k] ?? '')}</textarea></label>`;
    const linhaT = (r, v, b) => `<div class="linha"><span>${r}</span>${b ? `<b>${v}</b>` : `<span>${v}</span>`}</div>`;
    const totHtml = c => linhaT('Serviços', moeda(c.mo)) +
      (st.o.fornecedor === 'marceneiro' ? linhaT('Materiais', moeda(c.mat)) : linhaT('Materiais', 'não somados (' + FORN[st.o.fornecedor].toLowerCase() + ')')) +
      (c.aj ? linhaT(c.aj < 0 ? 'Desconto' : 'Acréscimo', moeda(c.aj)) : '') + linhaT('TOTAL', moeda(c.total), 1) +
      (c.repTerc ? linhaT('Repasse aos terceirizados', moeda(c.repTerc)) : '') + (c.repAux ? linhaT('Valor combinado com auxiliares', moeda(c.repAux)) : '') + (c.repTotal ? linhaT('Fica com você', moeda(c.total - c.repTotal), 1) : '');
    const gravar = async () => { if (await salvar(st) && !idDe()) try { history.replaceState(null, '', '#/orcamento?id=' + st.o.id); } catch (_) {} };
    const mudou = async () => { pinta(); await gravar(); };
    const pintaTot = () => { el.querySelector('#tot').innerHTML = totHtml(calcular(st.o, st.ats, st.mats, exMap)); };

    function pinta() {
      const y = scrollY, c = calcular(st.o, st.ats, st.mats, exMap), o = st.o;
      const lin = (a, i) => { const t = exMap[a.executorId]?.tipo === 'terceiro'; return `<div class="linha" data-at="${i}" role="button" tabindex="0" style="cursor:pointer"><span>${t ? '<span class="tag">TERCEIRIZADO</span>' : ''}${esc(a.descricao)}<small>${esc(tNome[a.tipoServicoId] || '')} · ${t ? 'Terceirizado: ' : ''}${esc(exMap[a.executorId]?.nome || '?')}${t ? ` · repasse ${moeda(c.rep[i])} · ${STT[a.statusTerceiro]}` : (c.rep[i] ? ` · combinado ${moeda(c.rep[i])}` : '')}</small></span><b>${moeda(a.valor)}</b></div>`; };
      const idx = st.ats.map((a, i) => [a, i]), pr = idx.filter(([a]) => exMap[a.executorId]?.tipo !== 'terceiro'), te = idx.filter(([a]) => exMap[a.executorId]?.tipo === 'terceiro');
      const blocoAt = (pr.length ? '<h3 style="margin:6px 0">Execução própria e auxiliares</h3>' + pr.map(([a, i]) => lin(a, i)).join('') : '') +
        (te.length ? `<div class="bloco-terc"><h3 style="margin:6px 0">Executados por TERCEIRIZADOS</h3>${te.map(([a, i]) => lin(a, i)).join('')}<div class="linha"><span>Total de repasse aos terceirizados</span><b>${moeda(c.repTerc)}</b></div></div>` : '') || '<p class="dica">Nenhum serviço adicionado.</p>';
      el.innerHTML = `${o.clienteId ? '' : '<div class="alerta">Escolha o cliente para o orçamento começar a ser salvo automaticamente.</div>'}
<div class="card"><h2>${o.numero ? 'Orçamento ' + o.numero : 'Novo orçamento'}</h2>
  <label class="campo"><span>Cliente</span>${sel('clienteId', [['', '— escolha o cliente —'], ...clientes.map(x => [x.id, x.nome])])}</label>
  <button class="btn mini sec" data-a="novoCli" style="margin-bottom:12px">+ Novo cliente</button>
  ${inp('descricao', 'Descrição do trabalho')}${inp('data', 'Data', 'date')}${inp('validade', 'Válido até', 'date')}
  <label class="campo"><span>Situação</span>${sel('status', Object.entries(STATUS))}</label></div>
<div class="card"><h2>Serviços</h2>
  ${blocoAt}
  <button class="btn sec" data-a="addAt">+ Adicionar serviço</button><a class="btn mini sec" style="margin-top:10px" href="#/terceirizados">Cadastro de terceirizados</a></div>
<div class="card"><h2>Materiais</h2>
  <label class="campo"><span>Materiais fornecidos por</span>${sel('fornecedor', Object.entries(FORN))}</label>
  ${st.mats.map((m, i) => `<div class="linha" data-mat="${i}" role="button" tabindex="0" style="cursor:pointer"><span>${esc(m.item)}<small>${m.qtd} ${esc(m.unidade)} × ${moeda(m.preco)}${m.precoCotado != null ? ' · cotado ' + moeda(m.precoCotado) : ''}</small></span><span style="text-align:right"><b>${moeda(m.qtd * m.preco)}</b><br><button class="btn mini sec" data-a="pq" data-i="${i}">Pesquisar preço</button></span></div>`).join('') || '<p class="dica">Nenhum material adicionado.</p>'}
  <div class="acoes"><button class="btn sec" data-a="addMat">+ Item</button><button class="btn sec" data-a="addCat">+ Do catálogo</button></div></div>
<div class="card"><h2>Desconto ou acréscimo</h2><div class="acoes">${sel('ajusteSinal', [[-1, 'Desconto'], [1, 'Acréscimo']])}${sel('ajusteModo', [['valor', 'em R$'], ['pct', 'em %']])}</div>${inp('ajusteValor', 'Valor', 'number')}</div>
<div class="card" id="tot">${totHtml(c)}</div>
<div class="card"><h2>Condições</h2>${inp('garantiaDias', 'Garantia (dias após a conclusão)', 'number')}${ta('condicoes', 'Condições de pagamento')}${ta('obs', 'Observações')}</div>
<button class="btn" data-a="salvar">Salvar orçamento</button>
${o.id ? `${o.servicoId ? `<a class="btn" href="#/servico?id=${o.servicoId}">Ver serviço</a>` : ''}<a class="btn sec" href="#/orcamento-doc?id=${o.id}">Ver orçamento para o cliente</a><button class="btn sec" data-a="modelo">Salvar como modelo recorrente</button><button class="btn sec" data-a="dup">Duplicar</button><button class="btn perigo" data-a="del">Excluir orçamento</button>` : ''}`;
      scrollTo(0, y);
    }

    const abrirAt = async i => {
      const a = i == null ? null : st.ats[i];
      if (a) {
        const v = await Cad.ficha(a.descricao, `<p>${esc(tNome[a.tipoServicoId] || '')} · ${esc(exMap[a.executorId]?.nome || '')}</p><p><b>${moeda(a.valor)}</b></p>`, [['editar', 'Editar', ''], ['excluir', 'Excluir', 'perigo']]);
        if (v === 'excluir') { if (await confirmar('Excluir este serviço?', 'Excluir', true)) { st.ats.splice(i, 1); await mudou(); } return; }
        if (v !== 'editar') return;
      }
      const o = await formAtividade(a, false); if (!o) return;
      exs.splice(0, exs.length, ...await DB.todos('executores')); Object.assign(exMap, Object.fromEntries(exs.map(e => [e.id, e])));
      if (a) st.ats[i] = o; else st.ats.push(o);
      await mudou();
    };
    const abrirMat = async (i, base) => {
      const m = i == null ? null : st.mats[i];
      if (m) {
        const v = await Cad.ficha(m.item, `<p>${m.qtd} ${esc(m.unidade)} × ${moeda(m.preco)} = <b>${moeda(m.qtd * m.preco)}</b></p>`, [['editar', 'Editar', ''], ['excluir', 'Excluir', 'perigo']]);
        if (v === 'excluir') { if (await confirmar('Excluir este material?', 'Excluir', true)) { st.mats.splice(i, 1); await mudou(); } return; }
        if (v !== 'editar') return;
      }
      const ini = m || base || {};
      const r = await formulario(m ? 'Editar material' : 'Novo material', [
        { nome: 'item', rotulo: 'Material', obrig: true },
        { nome: 'qtd', rotulo: 'Quantidade', tipo: 'number', obrig: true, padrao: 1 },
        { nome: 'unidade', rotulo: 'Unidade', tipo: 'select', opcoes: [...new Set([...Cad.unidades(), ini.unidade].filter(Boolean))].map(u => [u, u]) },
        { nome: 'preco', rotulo: 'Preço unitário usado no orçamento (R$)', tipo: 'number', obrig: true },
        { nome: 'precoCotado', rotulo: 'Preço sugerido/cotado (R$)', tipo: 'number' }], ini);
      if (!r) return;
      const o = { ...ini, ...r }; if (r.precoCotado != null && r.precoCotado !== (ini.precoCotado ?? null)) { // preço digitado vira cotação no histórico
        const mid = await garantirMaterial(o); await DB.salvar('cotacoes', { materialId: mid, data: hoje(), site: 'Digitado manualmente', preco: r.precoCotado }); await Cad.recalcular(mid); }
      if (m) st.mats[i] = o; else st.mats.push(o);
      await mudou();
    };
    const pesquisar = async i => {
      const m = st.mats[i]; await Cad.pesquisarPreco(m.item);
      if (!await confirmar('Deseja registrar o preço encontrado?', 'Registrar')) return;
      const r = await Cad.novaCotacao(await garantirMaterial(m)); if (!r) return;
      m.precoCotado = r.preco; if (await confirmar(`Usar ${moeda(r.preco)} como preço unitário deste item?`, 'Usar')) m.preco = r.preco;
      await mudou();
    };

    el.onchange = async e => {
      const t = e.target, k = t.dataset.k; if (!k) return;
      st.o[k] = NUM.includes(k) ? (t.value === '' ? null : Number(t.value)) : t.value;
      if (k === 'fornecedor' || k === 'clienteId') pinta(); else pintaTot();
      await gravar();
      if (k === 'status' && t.value === 'aprovado' && !st.o.servicoId && st.o.id && await confirmar('Criar o serviço a partir deste orçamento aprovado?', 'Criar serviço')) {
        const sid = await Srv.criarDeOrcamento(st); await gravar(); location.hash = '#/servico?id=' + sid;
      }
    };
    el.onclick = async e => {
      const b = e.target.closest('[data-a]');
      if (!b) { const a = e.target.closest('[data-at]'), m = e.target.closest('[data-mat]'); if (a) abrirAt(+a.dataset.at); else if (m) abrirMat(+m.dataset.mat); return; }
      const a = b.dataset.a, i = +b.dataset.i;
      if (a === 'addAt') abrirAt(null);
      else if (a === 'addMat') abrirMat(null);
      else if (a === 'pq') pesquisar(i);
      else if (a === 'addCat') {
        const cat = (await DB.todos('materiais')).sort(porNome); if (!cat.length) return toast('O catálogo está vazio. Cadastre em Mais → Materiais.');
        const r = await formulario('Material do catálogo', [{ nome: 'id', rotulo: 'Material', tipo: 'select', opcoes: cat.map(x => [x.id, `${x.nome} (${x.unidade})`]) }, { nome: 'qtd', rotulo: 'Quantidade', tipo: 'number', padrao: 1, obrig: true }]);
        if (r) { const x = cat.find(c => c.id == r.id); st.mats.push({ materialId: x.id, item: x.nome, unidade: x.unidade, qtd: r.qtd, preco: x.ultimoPreco || 0, precoCotado: x.ultimoPreco ?? null }); await mudou(); }
      }
      else if (a === 'novoCli') {
        const r = await formulario('Novo cliente', [{ nome: 'nome', rotulo: 'Nome', obrig: true }, { nome: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel' }, { nome: 'endereco', rotulo: 'Endereço', tipo: 'textarea' }]);
        if (r) { r.id = await DB.salvar('clientes', r); clientes.push(r); clientes.sort(porNome); st.o.clienteId = r.id; await mudou(); }
      }
      else if (a === 'salvar') { if (!st.o.clienteId) return toast('Escolha o cliente primeiro.'); await gravar(); toast('Orçamento salvo.'); pinta(); }
      else if (a === 'modelo') {
        const r = await formulario('Orçamento recorrente', [{ nome: 'nome', rotulo: 'Nome do modelo', obrig: true, padrao: st.o.descricao }, { nome: 'periodoQtd', rotulo: 'Repetir a cada', tipo: 'number', padrao: 6, obrig: true },
          { nome: 'periodoUn', rotulo: 'Unidade', tipo: 'select', opcoes: [['dias', 'dias'], ['meses', 'meses'], ['anos', 'anos']], padrao: 'meses' }, { nome: 'proxima', rotulo: 'Próxima data', tipo: 'date', padrao: addPeriodo(hoje(), 6, 'meses'), obrig: true }]);
        if (!r) return; const o = st.o, strip = ({ id, orcamentoId, ...x }) => x;
        await DB.salvar('modelosOrcamento', { ...r, ativo: true, clienteId: o.clienteId, descricao: o.descricao, fornecedor: o.fornecedor, garantiaDias: o.garantiaDias, condicoes: o.condicoes, obs: o.obs,
          ajusteSinal: o.ajusteSinal, ajusteModo: o.ajusteModo, ajusteValor: o.ajusteValor, atividades: st.ats.map(strip), materiais: st.mats.map(strip) });
        toast('Modelo criado. Veja em Mais → Orçamentos recorrentes.');
      }
      else if (a === 'dup') { if (await confirmar('Criar uma cópia deste orçamento como rascunho?', 'Duplicar')) location.hash = '#/orcamento?id=' + await criar(st.o, st.ats, st.mats); }
      else if (a === 'del') {
        if (st.o.servicoId) return toast('Este orçamento já virou serviço e não pode ser excluído.');
        if (!await confirmar(`Excluir o orçamento ${st.o.numero}?`, 'Excluir', true)) return;
        for (const s of ['orcamentoAtividades', 'orcamentoMateriais']) for (const x of await DB.porIndice(s, 'orcamentoId', st.o.id)) await DB.excluir(s, x.id);
        await DB.excluir('orcamentos', st.o.id); location.hash = '#/orcamentos';
      }
    };
    pinta();
  }

  // ---------- orçamento simplificado (cliente): sem nenhum dado de repasse
  async function doc(el) {
    const st = await carregar(idDe()); if (!st.o) return el.innerHTML = '<div class="alerta">Orçamento não encontrado.</div>';
    const { o, ats, mats } = st, cl = (await DB.obter('clientes', o.clienteId)) || {}, c = calcular(o, ats, mats), e = App.cfg, forn = o.fornecedor;
    const mostra = forn === 'marceneiro' && mats.length;
    const txt = [`*Orçamento ${o.numero}*${e.empresaNome ? ' - ' + e.empresaNome : ''}`, `Cliente: ${cl.nome || ''}`, o.descricao, '', '*Serviços*', ...ats.map(a => `• ${a.descricao}: ${moeda(a.valor)}`),
      ...(mostra ? ['', '*Materiais*', ...mats.map(m => `• ${m.item} (${m.qtd} ${m.unidade}): ${moeda(m.qtd * m.preco)}`)] : []), '', `*Total: ${moeda(c.total)}*`, `Válido até ${data(o.validade)}`,
      o.condicoes ? 'Pagamento: ' + o.condicoes : '', o.garantiaDias ? `Garantia: ${o.garantiaDias} dias` : '', e.empresaRodape].filter(x => x != null && x !== '').join('\n');
    const wa = (cl.telefone ? Cad.zap(cl.telefone) : 'https://wa.me/') + '?text=' + encodeURIComponent(txt);
    const tab = (cab, linhas) => `<table><tr>${cab.map((h, i) => `<th class="${i ? 'd' : ''}">${h}</th>`).join('')}</tr>${linhas.map(l => `<tr>${l.map((x, i) => `<td class="${i ? 'd' : ''}">${x}</td>`).join('')}</tr>`).join('')}</table>`;
    el.innerHTML = `<div class="no-print"><a class="btn sec" href="#/orcamento?id=${o.id}">← Voltar ao orçamento</a></div>
<article class="doc" style="margin-top:12px">
  <div style="display:flex;gap:12px;align-items:center">${e.empresaLogo ? `<img src="${e.empresaLogo}" alt="" style="max-height:64px;max-width:120px">` : ''}<div><b style="font-size:1.15rem">${esc(e.empresaNome || 'Orçamento')}</b><br>${esc(e.empresaTel || '')}</div></div>
  <h2 style="margin-top:16px">Orçamento nº ${o.numero}</h2>
  <p>Data: ${data(o.data)} · Válido até: <b>${data(o.validade)}</b></p>
  <p><b>Cliente:</b> ${esc(cl.nome || '')}${cl.endereco ? '<br>' + esc(cl.endereco).replace(/\n/g, '<br>') : ''}</p>
  ${o.descricao ? `<p>${esc(o.descricao)}</p>` : ''}
  <h3>Serviços</h3>${tab(['Descrição', 'Valor'], ats.map(a => [esc(a.descricao), moeda(a.valor)]))}
  ${mostra ? `<h3>Materiais</h3>${tab(['Item', 'Qtd', 'Unit.', 'Total'], mats.map(m => [esc(m.item), `${m.qtd} ${esc(m.unidade)}`, moeda(m.preco), moeda(m.qtd * m.preco)]))}` : ''}
  ${forn === 'cliente' && mats.length ? `<h3>Materiais fornecidos pelo cliente</h3><p>${mats.map(m => `${esc(m.item)} (${m.qtd} ${esc(m.unidade)})`).join('; ')}</p>` : ''}
  ${c.aj ? `<p class="d">${c.aj < 0 ? 'Desconto' : 'Acréscimo'}: ${moeda(c.aj)}</p>` : ''}
  <p class="d" style="font-size:1.25rem"><b>Total: ${moeda(c.total)}</b></p>
  ${o.condicoes ? `<p><b>Pagamento:</b> ${esc(o.condicoes)}</p>` : ''}${o.garantiaDias ? `<p><b>Garantia:</b> ${o.garantiaDias} dias após a conclusão.</p>` : ''}${o.obs ? `<p><b>Obs.:</b> ${esc(o.obs)}</p>` : ''}
  ${e.empresaRodape ? `<p style="margin-top:18px;font-size:.85rem">${esc(e.empresaRodape).replace(/\n/g, '<br>')}</p>` : ''}
</article>
<div class="no-print"><a class="btn" data-w target="_blank" rel="noopener" href="${esc(wa)}">Enviar pelo WhatsApp</a><button class="btn sec" data-p>Imprimir / salvar como PDF</button></div>`;
    const enviado = async () => { if (o.status === 'rascunho') { o.status = 'enviado'; await DB.salvar('orcamentos', o); toast('Situação alterada para “Enviado ao cliente”.'); } };
    el.querySelector('[data-w]').onclick = enviado;
    el.querySelector('[data-p]').onclick = () => { print(); enviado(); };
  }

  // ---------- modelos recorrentes
  async function modelos(el) {
    const [ms, cs] = await Promise.all([DB.todos('modelosOrcamento'), DB.todos('clientes')]), nome = Object.fromEntries(cs.map(c => [c.id, c.nome])), lim = addDias(hoje(), 7);
    ms.sort((a, b) => a.proxima.localeCompare(b.proxima));
    el.innerHTML = `<p class="dica">Para criar um modelo, abra um orçamento e toque em “Salvar como modelo recorrente”. Quando a data chegar, o sistema sugere o orçamento aqui e na tela Início.</p><div class="card">${ms.map(m => `<div class="linha" data-id="${m.id}" role="button" tabindex="0" style="cursor:pointer"><span>${esc(m.nome)}<small>${esc(nome[m.clienteId] || '?')} · a cada ${m.periodoQtd} ${m.periodoUn} · próxima ${data(m.proxima)}${m.ativo ? '' : ' · inativo'}</small></span><b>${m.ativo && m.proxima <= lim ? 'Sugerido' : '›'}</b></div>`).join('') || '<div class="vazio">Nenhum modelo ainda.</div>'}</div>`;
    el.onclick = async e => {
      const row = e.target.closest('[data-id]'); if (!row) return;
      const m = ms.find(x => x.id == row.dataset.id);
      const v = await Cad.ficha(m.nome, `<p>${esc(nome[m.clienteId] || '')}<br>A cada ${m.periodoQtd} ${m.periodoUn}. Próxima: <b>${data(m.proxima)}</b></p><p>${m.atividades.length} serviço(s), ${m.materiais.length} material(is).</p>`,
        [['gerar', 'Gerar orçamento (rascunho)', ''], ['adiar', 'Adiar 7 dias', 'sec'], ['editar', 'Editar', 'sec'], ['excluir', 'Excluir', 'perigo']]);
      if (v === 'gerar') {
        const { clienteId, descricao, fornecedor, garantiaDias, condicoes, obs, ajusteSinal, ajusteModo, ajusteValor } = m;
        const novoId = await criar({ clienteId, descricao, fornecedor, garantiaDias, condicoes, obs, ajusteSinal, ajusteModo, ajusteValor, modeloOrigemId: m.id }, m.atividades, m.materiais);
        do m.proxima = addPeriodo(m.proxima, m.periodoQtd, m.periodoUn); while (m.proxima <= hoje());
        await DB.salvar('modelosOrcamento', m); location.hash = '#/orcamento?id=' + novoId;
      } else if (v === 'adiar') { m.proxima = addDias(m.proxima, 7); await DB.salvar('modelosOrcamento', m); App.ir(); }
      else if (v === 'editar') {
        const r = await formulario('Editar modelo', [{ nome: 'nome', rotulo: 'Nome', obrig: true }, { nome: 'periodoQtd', rotulo: 'Repetir a cada', tipo: 'number', obrig: true },
          { nome: 'periodoUn', rotulo: 'Unidade', tipo: 'select', opcoes: [['dias', 'dias'], ['meses', 'meses'], ['anos', 'anos']] }, { nome: 'proxima', rotulo: 'Próxima data', tipo: 'date', obrig: true }, { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox' }], m);
        if (r) { await DB.salvar('modelosOrcamento', { ...m, ...r }); App.ir(); }
      } else if (v === 'excluir' && await confirmar(`Excluir o modelo “${m.nome}”?`, 'Excluir', true)) { await DB.excluir('modelosOrcamento', m.id); App.ir(); }
    };
  }

  App.provedoresLembrete.push(async () => {
    await expirar(); const out = [], lim = addDias(hoje(), 3);
    for (const o of await DB.todos('orcamentos')) if (o.status === 'enviado' && o.validade <= lim) out.push({ texto: `O orçamento ${o.numero} vence em ${data(o.validade)}.`, href: '#/orcamento?id=' + o.id, acao: 'Abrir' });
    for (const m of await DB.todos('modelosOrcamento')) if (m.ativo && m.proxima <= addDias(hoje(), 7)) out.push({ texto: `Sugestão de orçamento recorrente: “${m.nome}” (${data(m.proxima)}).`, href: '#/modelos', acao: 'Ver' });
    return out;
  });
  App.rota('orcamentos', { titulo: 'Orçamentos', render: lista });
  App.rota('orcamento', { titulo: 'Orçamento', nav: 'orcamentos', render: editor });
  App.rota('orcamento-doc', { titulo: 'Orçamento para o cliente', nav: 'orcamentos', render: doc });
  App.rota('modelos', { titulo: 'Orçamentos recorrentes', render: modelos });
  return { formAtividade, calcular, carregar, STATUS, STT, FORN, criar, addDias, addPeriodo };
})();
