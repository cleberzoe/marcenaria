// Etapa 4: orçamentos, modelos recorrentes e orçamento simplificado para o cliente.
const Orc = (() => {
  const { esc, moeda, data, toast, confirmar, formulario, hoje } = App;
  const STATUS = { rascunho: 'Orçamento', enviado: 'Enviado ao cliente', aprovado: 'Aprovado pelo cliente', execucao: 'Em execução', concluido: 'Concluído', recusado: 'Recusado', expirado: 'Expirado', cancelado: 'Cancelado' };
  // Progressão visual da situação (cores do infográfico): 5 etapas; recusado/expirado ficam fora do fluxo.
  const FLUXO = ['rascunho', 'enviado', 'aprovado', 'execucao', 'concluido'];
  const ETAPA = { rascunho: 'Orçamento', enviado: 'Enviado', aprovado: 'Aprovado', execucao: 'Em execução', concluido: 'Concluído' };
  const SVG = d => `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICO = {
    rascunho: SVG('<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 7l3 3"/>'),
    enviado: SVG('<path d="M21 3L3 11l7 3 3 7z"/><path d="M10 14l11-11"/>'),
    aprovado: SVG('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>'),
    execucao: SVG('<path d="M14 6l4 4"/><path d="M3 21l3-1 10-10-3-3L3 17z"/><path d="M15 3l6 6"/>'),
    concluido: SVG('<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>')
  };
  const progresso = (status, clicavel) => {
    const i = FLUXO.indexOf(status), tag = clicavel ? 'button type="button"' : 'div', fim = clicavel ? 'button' : 'div';
    return `<div class="prog${i < 0 ? ' fora' : ''}">${FLUXO.map((k, j) => `<${tag} class="pe s-${k}${j < i ? ' feito' : j === i ? ' atual' : ''}"${clicavel ? ` data-etapa="${k}" aria-label="Mudar situação para ${ETAPA[k]}"` : ''}${j === i ? ' aria-current="step"' : ''}>
<span class="pb">${j < i ? SVG('<path d="M6 12.5l4 4 8-9"/>') : ICO[k]}</span><span class="pl"><i></i></span><span class="pn">0${j + 1}</span><span class="pt">${ETAPA[k]}</span></${fim}>`).join('')}</div>` +
      (i < 0 ? `<p class="prog-fora s-${status}">Pedido ${esc(STATUS[status] || status).toLowerCase()}: fora do fluxo. Toque numa etapa para retomar.</p>` : '');
  };
  // Prioridade escolhida pelo usuário: ordena a lista "Pedidos em aberto" da tela inicial
  const PRIO = { urgente: 'Urgente', alta: 'Alta', normal: 'Normal', baixa: 'Baixa' }, PRIO_ORD = Object.keys(PRIO);
  const prioDe = o => PRIO[o.prioridade] ? o.prioridade : 'normal';
  const etqPrio = (o, btn) => { const p = prioDe(o); return btn ? `<button type="button" class="prio p-${p}" data-prio="${o.id}" aria-label="Prioridade ${PRIO[p]}: tocar para mudar">${p === 'normal' ? '☆' : '★'} ${PRIO[p]}</button>` : p === 'normal' ? '' : `<span class="prio p-${p}">★ ${PRIO[p]}</span>`; };
  // ---------- ordenação das listas (Início, Pedidos e Serviços): cada tela guarda a sua escolha no aparelho
  const ORDENS = { prio: 'Prioridade', visita: 'Data da próxima visita', valor: 'Valor do serviço' };
  const ordemDe = tela => { try { const v = localStorage.getItem('ordem-' + tela); return ORDENS[v] ? v : 'prio'; } catch (_) { return 'prio'; } };
  const seletorOrdem = tela => { const a = ordemDe(tela);
    return `<label class="ordem"><span>Ordenar por</span><select data-ordem="${tela}" aria-label="Ordenar por">${Object.entries(ORDENS).map(([k, v]) => `<option value="${k}"${k === a ? ' selected' : ''}>${v}</option>`).join('')}</select></label>`; };
  // próxima visita agendada ("aaaa-mm-dd hh:mm") ligada ao pedido ou ao serviço; as atrasadas vêm primeiro; '' = nenhuma
  const proxVisita = (vs, orcId, srvId) => vs.filter(v => v.status === 'agendada' && ((orcId && +v.orcamentoId === +orcId) || (srvId && +v.servicoId === +srvId)))
    .map(v => v.data + ' ' + (v.hora || '')).sort()[0] || '';
  const txtVisita = vis => vis ? ` · próxima visita ${data(vis.slice(0, 10))}` : '';
  // l: itens { prio, visita, valor, ... }; "resto" desempata. Sem visita vai para o fim; valor do maior para o menor.
  const ordenar = (l, tela, resto = () => 0) => {
    const pr = x => PRIO_ORD.indexOf(x.prio), m = ordemDe(tela);
    const cmp = m === 'visita' ? (a, b) => (!a.visita - !b.visita) || a.visita.localeCompare(b.visita) || pr(a) - pr(b)
      : m === 'valor' ? (a, b) => (+b.valor || 0) - (+a.valor || 0) || pr(a) - pr(b) : (a, b) => pr(a) - pr(b);
    return l.sort((a, b) => cmp(a, b) || resto(a, b));
  };
  if (typeof document !== 'undefined') document.addEventListener('change', async e => {
    const s = e.target.closest?.('[data-ordem]'); if (!s) return;
    try { localStorage.setItem('ordem-' + s.dataset.ordem, s.value); } catch (_) {}
    const y = scrollY; await App.ir(); scrollTo(0, y); // mantém a posição da tela
  });
  // 1.17.0: a situação já aparece na faixa colorida e na etiqueta; a barrinha de etapas deixou de ser mostrada nas listas
  const miniProg = () => '';
  // a dica da estrela some depois que a pessoa usa a estrela uma vez
  const dicaPrio = () => { try { return localStorage.getItem('dica-prio') === '1'; } catch (_) { return true; } };
  const STT = { na: 'Não se aplica', pendente: 'Ainda não enviado ao terceirizado', enviado: 'Enviado ao terceirizado', aprovado: 'Aprovado pelo terceirizado', recusado: 'Recusado pelo terceirizado' };
  const FORN = { marceneiro: 'Marceneiro (eu compro)', cliente: 'Cliente (ele compra)', na: 'Não se aplica' };
  const NUM = ['clienteId', 'ajusteSinal', 'garantiaDias', 'ajusteValor', 'pagParcelas', 'pagTotalCartao'];
  const soma = a => a.reduce((s, x) => s + x, 0);
  const porNome = (a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR');
  const idDe = () => +new URLSearchParams(location.hash.split('?')[1] || '').get('id') || null;
  const addDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const addPeriodo = (iso, q, u) => {
    if (u === 'dias') return addDias(iso, q);
    const d = new Date(iso + 'T12:00:00'), dia = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + (u === 'anos' ? 12 * q : q));
    d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return d.toISOString().slice(0, 10);
  };
  const FORMAS_PAG = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Cartão de débito', credito: 'Cartão de crédito' };
  // divide o total em n parcelas (em centavos); a última absorve a diferença de arredondamento
  const parcelas = (total, n) => { n = Math.min(60, Math.max(1, Math.floor(n) || 1)); const cent = Math.round(total * 100), b = Math.floor(cent / n);
    return Array.from({ length: n }, (_, i) => (i < n - 1 ? b : cent - b * (n - 1)) / 100); };
  const totalCartao = (o, total) => +o.pagTotalCartao > 0 ? +o.pagTotalCartao : total;
  const pagTexto = (o, total) => {
    if (!o.pagForma) return ''; if (o.pagForma !== 'credito') return FORMAS_PAG[o.pagForma];
    const tc = totalCartao(o, total), ps = parcelas(tc, o.pagParcelas), n = ps.length;
    return `Cartão de crédito em ${n}x de ${moeda(ps[0])}${ps[n - 1] !== ps[0] ? ` (última de ${moeda(ps[n - 1])})` : ''}, total no cartão ${moeda(tc)}`;
  };
  const novo = () => ({ prioridade: 'normal', data: hoje(), validade: addDias(hoje(), App.cfg.validadeDias || 30), status: 'rascunho', fornecedor: 'marceneiro',
    garantiaDias: App.cfg.garantiaDias ?? null, pagForma: '', pagParcelas: null, pagTotalCartao: null, ajusteSinal: -1, ajusteModo: 'valor', ajusteValor: null, condicoes: '', obs: '', descricao: '' });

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

  // pagamentos do pedido: os lançados antes da aprovação (orcamentoId) + os do serviço gerado (servicoId)
  const recsDoPedido = async o => {
    const a = await DB.porIndice('recebimentos', 'orcamentoId', o.id), b = o.servicoId ? await DB.porIndice('recebimentos', 'servicoId', o.servicoId) : [], m = new Map();
    [...a, ...b].forEach(r => m.set(r.id, r));
    return [...m.values()].sort((x, y) => (x.dataRecebida || x.vencimento || '').localeCompare(y.dataRecebida || y.vencimento || ''));
  };
  const pagoDe = rs => soma(rs.filter(r => r.status === 'recebido').map(r => +r.valor || 0));
  const etqPag = (pago, total) => pago <= 0.004 ? ['pg-zero', 'Sem pagamento'] : pago + 0.004 < total ? ['pg-parcial', 'Parcial'] : ['pg-pago', 'Pago'];
  // ---------- lista
  let filtro = '';
  async function lista(el) {
    await expirar();
    const [os, cs, ats, mats, rcs, vs] = await Promise.all(['orcamentos', 'clientes', 'orcamentoAtividades', 'orcamentoMateriais', 'recebimentos', 'visitas'].map(s => DB.todos(s)));
    const nome = Object.fromEntries(cs.map(c => [c.id, c.nome]));
    const l = ordenar(os.filter(o => filtro ? o.status === filtro : o.status !== 'cancelado').map(o => { const c = calcular(o, ats.filter(a => a.orcamentoId === o.id), mats.filter(m => m.orcamentoId === o.id));
      return { o, c, prio: prioDe(o), visita: proxVisita(vs, o.id, o.servicoId), valor: c.total }; }), 'pedidos', (a, b) => b.o.numero.localeCompare(a.o.numero));
    el.innerHTML = `<a class="btn" href="#/orcamento">Novo pedido</a>
      <div class="filtros"><select id="fil" aria-label="Situação"><option value="">Todas as situações (menos canceladas)</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${filtro === k ? 'selected' : ''}>${v}</option>`).join('')}</select>${seletorOrdem('pedidos')}</div>
      <div class="card" style="margin-top:12px">${l.map(({ o, c, visita }) => {
        const pg = etqPag(pagoDe(rcs.filter(r => r.status === 'recebido' && (r.orcamentoId === o.id || (o.servicoId && r.servicoId === o.servicoId)))), c.total);
        return `<a class="linha ped s-${o.status}" href="#/orcamento?id=${o.id}"><span><span class="nm">${esc(nome[o.clienteId] || '?')}</span><small>${esc(o.descricao || '')}${o.validade && (o.status === 'enviado' || o.status === 'rascunho') ? ' · até ' + data(o.validade) : ''}${txtVisita(visita)}</small><span class="etq st">${STATUS[o.status]}</span> ${etqPrio(o)}${miniProg(o.status)}</span><span style="text-align:right"><b>${moeda(c.total)}</b><span class="num">${o.numero}</span><span class="etq ${pg[0]}">${pg[1]}</span></span></a>`; }).join('')
        || `<div class="vazio">${os.length ? 'Nenhum pedido nesta situação.' : 'Nenhum pedido ainda. Toque em “Novo pedido”.'}</div>`}</div>`;
    el.querySelector('#fil').onchange = e => { filtro = e.target.value; lista(el); };
  }

  // ---------- editor
  async function editor(el) {
    const id = idDe();
    const [clientes, tipos, exs] = await Promise.all([DB.todos('clientes'), DB.todos('tiposServico'), DB.todos('executores')]);
    clientes.sort(porNome);
    const st = id ? await carregar(id) : { o: novo(), ats: [], mats: [] };
    const cliIni = +new URLSearchParams(location.hash.split('?')[1] || '').get('cliente');
    if (!id && cliIni && clientes.some(x => x.id === cliIni)) st.o.clienteId = cliIni;
    if (!st.o) return el.innerHTML = '<div class="alerta">Pedido não encontrado.</div>';
    const exMap = Object.fromEntries(exs.map(e => [e.id, e])), tNome = Object.fromEntries(tipos.map(t => [t.id, t.nome]));
    const opt = (ops, at) => ops.map(([v, t]) => `<option value="${esc(v)}" ${String(at ?? '') === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('');
    const sel = (k, ops, rot) => `<select data-k="${k}"${rot ? ` aria-label="${rot}"` : ''}>${opt(ops, st.o[k])}</select>`;
    const inp = (k, r, t = 'text') => App.campo(r, `<input data-k="${k}" type="${t}" ${t === 'number' ? 'step="any" inputmode="decimal"' : ''} value="${esc(st.o[k] ?? '')}">`, t);
    const uniAj = () => st.o.ajusteModo === 'pct' ? '%' : 'R$'; // unidade mostrada no campo do desconto
    const ta = (k, r) => `<label class="campo"><span>${r}</span><textarea data-k="${k}" rows="3">${esc(st.o[k] ?? '')}</textarea></label>`;
    const linhaT = (r, v, b, cls = '') => `<div class="linha${cls}"><span>${r}</span>${b ? `<b>${v}</b>` : `<span>${v}</span>`}</div>`;
    // Resumo de valores: o que o cliente paga em cima; repasses e o que fica com você num bloco separado (não vai ao cliente)
    const totHtml = c => `<h2 class="sec-t">Resumo de valores</h2>` + linhaT('Serviços', moeda(c.mo)) +
      (st.o.fornecedor === 'marceneiro' ? linhaT('Materiais', moeda(c.mat)) : linhaT('Materiais', 'não somados')) +
      (c.aj ? linhaT(c.aj < 0 ? 'Desconto' : 'Acréscimo', moeda(c.aj)) : '') + linhaT('Total do pedido', moeda(c.total), 1, ' tot-final') +
      (c.repTotal ? `<div class="interno"><p class="interno-t">Só para você · não aparece no orçamento</p>${c.repTerc ? linhaT('Repasse aos terceirizados', moeda(c.repTerc)) : ''}${c.repAux ? linhaT('Combinado com auxiliares', moeda(c.repAux)) : ''}${linhaT('Fica com você', moeda(c.total - c.repTotal), 1)}</div>` : '');
    const recarregar = async () => { st.recs = st.o.id ? await recsDoPedido(st.o) : []; st.vis = st.o.clienteId ? (await DB.todos('visitas')).filter(v => v.clienteId === st.o.clienteId) : []; };
    const salvarRec = async (base, titulo, fixo) => {
      const c0 = calcular(st.o, st.ats, st.mats, exMap), o = await Fin.formPagamento(base, { titulo, fixoRecebido: fixo, valor: Math.max(0, c0.total - pagoDe(st.recs)) || '', padroes: Fin.padroesPag(st.o) });
      if (!o) return;
      await DB.salvar('recebimentos', { ...o, orcamentoId: st.o.id, ...(st.o.servicoId ? { servicoId: st.o.servicoId } : {}) }); await recarregar(); pinta();
    };
    const abrirRec = async id => {
      const r = st.recs.find(x => x.id === id); if (!r) return;
      const v = await Cad.ficha(moeda(r.valor), `<p>${r.status === 'recebido' ? 'Recebido em ' + data(r.dataRecebida) : 'Vence em ' + data(r.vencimento)} · ${esc(Fin.rotForma(r))}</p>`,
        [...(r.status === 'previsto' ? [['receber', 'Registrar como recebido', '']] : []), ['editar', 'Editar', 'sec'], ['excluir', 'Excluir', 'perigo']]);
      if (v === 'receber') await salvarRec(r, 'Registrar recebimento', true); else if (v === 'editar') await salvarRec(r, 'Editar pagamento');
      else if (v === 'excluir' && await confirmar('Excluir este pagamento?', 'Excluir', true)) { await DB.excluir('recebimentos', r.id); await recarregar(); pinta(); }
    };
    const gravar = async () => { if (await salvar(st) && !idDe()) try { history.replaceState(history.state, '', '#/orcamento?id=' + st.o.id); } catch (_) {} };
    const mudou = async () => { pinta(); await gravar(); if (!st.recs.length && st.o.id) { await recarregar(); pinta(); } };
    const parcHtml = c => {
      const o = st.o; if (o.pagForma !== 'credito') return '';
      const tc = totalCartao(o, c.total), ac = tc - c.total, ps = parcelas(tc, o.pagParcelas), n = ps.length;
      return `<div class="parc-res"><span>${n}x de <b>${moeda(ps[0])}</b>${ps[n - 1] !== ps[0] ? ` <small>(última de ${moeda(ps[n - 1])})</small>` : ''}</span><span class="mudo">Total no cartão ${moeda(tc)}</span></div>` +
        (ac > 0.004 ? `<p class="dica">Acréscimo do cartão: ${moeda(ac)} (${(c.total ? ac / c.total * 100 : 0).toFixed(2).replace('.', ',')}%) sobre o total do pedido.</p>` : '') +
        (ac < -0.004 ? '<p class="alerta">O total no cartão está menor que o total do pedido.</p>' : '') +
        (n > 1 ? `<details class="parc-lista"><summary>Ver as ${n} parcelas</summary>${ps.map((v, i) => linhaT(`Parcela ${i + 1}/${n}`, moeda(v))).join('')}</details>` : '');
    };
    // valores que mudam enquanto a pessoa digita (sem redesenhar a tela inteira)
    const pintaTot = () => {
      const c = calcular(st.o, st.ats, st.mats, exMap), pago = pagoDe(st.recs || []), pct = c.total > 0 ? Math.min(100, pago / c.total * 100) : 0;
      el.querySelector('#tot').innerHTML = totHtml(c); const p = el.querySelector('#parc'); if (p) p.innerHTML = parcHtml(c);
      const v = { total: moeda(c.total), saldo: moeda(Math.max(0, c.total - pago)), aj: c.aj ? `${c.aj < 0 ? 'Desconto' : 'Acréscimo'} de ${moeda(Math.abs(c.aj))} no total` : 'Sem desconto nem acréscimo', desc: st.o.descricao || 'Sem descrição' };
      el.querySelectorAll('[data-v]').forEach(x => { if (v[x.dataset.v] != null) x.textContent = v[x.dataset.v]; });
      el.querySelectorAll('.barra-pag i').forEach(x => x.style.width = pct + '%');
      el.querySelector('#uni-aj').dataset.u = uniAj();
    };
    // cabeçalho de cada seção: título, um resumo curto à direita e, se houver, uma ação
    const cabSec = (titulo, meta = '', acao = '') => `<div class="sec-h"><h2 class="sec-t">${titulo}</h2>${meta ? `<span class="sec-m">${meta}</span>` : ''}${acao}</div>`;
    // escolha curta (2 ou 3 opções) como botões lado a lado
    const seg = (k, ops, rot) => `<div class="seg" role="radiogroup" aria-label="${rot}">${ops.map(([v, t]) => `<label><input type="radio" name="seg-${k}" data-k="${k}" value="${esc(v)}"${String(st.o[k] ?? '') === String(v) ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>`;
    const SECOES = [['dados', 'Dados'], ['visitas', 'Visitas'], ['servicos', 'Serviços'], ['materiais', 'Materiais'], ['ajuste', 'Desconto'], ['pagamento', 'Pagamento'], ['condicoes', 'Condições']];
    let sitPintada = st.o.status; // para animar as etapas só quando a situação muda
    let espiao = null; // destaca na barra de seções a seção que está na tela
    const LUPA = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';

    function pinta() {
      const y = scrollY, c = calcular(st.o, st.ats, st.mats, exMap), o = st.o;
      const pago = pagoDe(st.recs || []), prevd = soma((st.recs || []).filter(r => r.status === 'previsto').map(r => +r.valor || 0)), [pgc, pgt] = etqPag(pago, c.total);
      const hh = hoje(), cmv = Object.fromEntries(clientes.map(x => [x.id, x])), vv = st.vis || [], vAg = vv.filter(v => v.status === 'agendada').sort(Agenda.asc), vHist = vv.filter(v => v.status !== 'agendada').sort(Agenda.desc);
      const pct = c.total > 0 ? Math.min(100, pago / c.total * 100) : 0;
      // ---- Visitas: as agendadas à vista; realizadas e canceladas guardadas no histórico
      const visHtml = o.clienteId ? (vAg.map(v => Agenda.linha(v, cmv, hh, true)).join('') || '<p class="vazio-s">Nenhuma visita agendada.</p>') +
        (vHist.length ? `<details class="hist"><summary>Histórico (${vHist.length})</summary>${vHist.map(v => Agenda.linha(v, cmv, hh, true)).join('')}</details>` : '') +
        '<div class="sec-pe"><a class="lnk" href="#/agenda">Abrir a Agenda</a></div>' : '<p class="vazio-s">Escolha o cliente para agendar visitas.</p>';
      // ---- Serviços: próprios/auxiliares e, separados, os terceirizados
      const lin = (a, i) => { const t = exMap[a.executorId]?.tipo === 'terceiro'; return `<div class="linha item" data-at="${i}" role="button" tabindex="0"><span>${esc(a.descricao)}<small>${esc(tNome[a.tipoServicoId] || '')} · ${esc(exMap[a.executorId]?.nome || '?')}${t ? ` · repasse ${moeda(c.rep[i])} · ${STT[a.statusTerceiro]}` : (c.rep[i] ? ` · combinado ${moeda(c.rep[i])}` : '')}</small>${Cad.miniFotos(a.fotos)}</span><b>${moeda(a.valor)}</b></div>`; };
      const idx = st.ats.map((a, i) => [a, i]), pr = idx.filter(([a]) => exMap[a.executorId]?.tipo !== 'terceiro'), te = idx.filter(([a]) => exMap[a.executorId]?.tipo === 'terceiro');
      const blocoAt = !st.ats.length ? '<p class="vazio-s">Nenhum serviço ainda. Adicione a mão de obra que será cobrada.</p>'
        : (te.length && pr.length ? '<h3 class="sub-t">Execução própria e auxiliares</h3>' : '') + pr.map(([a, i]) => lin(a, i)).join('') +
          (te.length ? `<h3 class="sub-t terc"><span class="tag">Terceirizados</span><span>repasse ${moeda(c.repTerc)}</span></h3>${te.map(([a, i]) => lin(a, i)).join('')}` : '');
      // ---- Materiais
      const blocoMat = st.mats.map((m, i) => `<div class="linha item"><span data-mat="${i}" role="button" tabindex="0">${esc(m.item)}<small>${m.qtd} ${esc(m.unidade)} × ${moeda(m.preco)}${m.precoCotado != null ? ' · cotado ' + moeda(m.precoCotado) : ''}</small>${Cad.miniFotos(m.fotos)}</span><b>${moeda(m.qtd * m.preco)}</b><button type="button" class="ico" data-a="pq" data-i="${i}" aria-label="Pesquisar preço de ${esc(m.item)}" title="Pesquisar preço">${LUPA}</button></div>`).join('')
        || '<p class="vazio-s">Nenhum material ainda.</p>';
      const nAg = vAg.length, cont = { visitas: nAg || '', servicos: st.ats.length || '', materiais: st.mats.length || '' };
      el.innerHTML = `${o.clienteId ? '' : '<div class="alerta">Escolha o cliente para o pedido começar a ser salvo automaticamente.</div>'}
<section class="card ped-cab s-${o.status}">
  <div class="cab-l1"><span class="cab-num">${o.numero ? 'Pedido ' + o.numero : 'Novo pedido'}</span><span class="etq st">${STATUS[o.status]}</span>${etqPrio(o)}</div>
  <p class="cab-cli">${esc(cmv[o.clienteId]?.nome || 'Cliente não escolhido')}</p><p class="cab-desc" data-v="desc">${esc(o.descricao || 'Sem descrição')}</p>
  <div class="kpis"><div><span>Total</span><b data-v="total">${moeda(c.total)}</b></div><div><span>Recebido</span><b>${moeda(pago)}</b></div><div><span>A receber</span><b data-v="saldo">${moeda(Math.max(0, c.total - pago))}</b></div></div>
  <div class="barra-pag" aria-hidden="true"><i style="width:${pct}%"></i></div>
  ${progresso(o.status, true)}
</section>
<nav class="secnav vidro" aria-label="Seções do pedido">${SECOES.map(([k, t]) => `<button type="button" data-ir="${k}">${t}${cont[k] ? ` <small>${cont[k]}</small>` : ''}</button>`).join('')}</nav>

<section class="card sec" id="sec-dados">${cabSec('Dados do pedido')}
  <label class="campo"><span>Cliente</span>${sel('clienteId', [['', '— escolha o cliente —'], ...clientes.map(x => [x.id, x.nome])])}</label>
  <div class="lnks"><button type="button" class="lnk" data-a="novoCli">+ Novo cliente</button>${o.clienteId ? `<a class="lnk" href="#/cliente?id=${o.clienteId}">Ver tudo do cliente</a>` : ''}</div>
  ${inp('descricao', 'Descrição do trabalho')}
  <div class="duas">${inp('data', 'Data', 'date')}${inp('validade', 'Válido até', 'date')}</div>
  <div class="duas"><label class="campo"><span>Prioridade</span>${sel('prioridade', Object.entries(PRIO))}</label><label class="campo"><span>Situação</span>${sel('status', Object.entries(STATUS))}</label></div>
</section>

<section class="card sec" id="sec-visitas">${cabSec('Visitas', '', o.clienteId ? '<button type="button" class="btn mini sec" data-a="visita">+ Agendar</button>' : '')}${visHtml}</section>

<section class="card sec" id="sec-servicos">${cabSec('Serviços', st.ats.length ? moeda(c.mo) : '')}
  ${blocoAt}
  ${st.ats.length ? '<p class="dica">Toque num serviço para ver, editar ou pôr fotos do local.</p>' : ''}
  <button class="btn add" data-a="addAt">+ Adicionar serviço</button>
  <div class="sec-pe"><a class="lnk" href="#/terceirizados">Cadastro de terceirizados</a></div>
</section>

<section class="card sec" id="sec-materiais">${cabSec('Materiais', st.mats.length ? (o.fornecedor === 'marceneiro' ? moeda(c.matTot) : 'não somados') : '')}
  <div class="campo"><span>Quem compra os materiais</span>${seg('fornecedor', [['marceneiro', 'Eu compro'], ['cliente', 'O cliente'], ['na', 'Não se aplica']], 'Quem compra os materiais')}</div>
  ${o.fornecedor !== 'marceneiro' && st.mats.length ? `<p class="dica">${o.fornecedor === 'cliente' ? 'O cliente compra: os materiais aparecem só como lista e não entram no total.' : 'Os materiais não entram no total.'}</p>` : ''}
  ${blocoMat}
  ${st.mats.length ? '<p class="dica">Toque num material para editar ou pôr fotos (aparecem no orçamento do cliente). A lupa pesquisa o preço.</p>' : ''}
  <div class="acoes"><button class="btn add" data-a="addMat">+ Item</button><button class="btn add" data-a="addCat">+ Do catálogo</button></div>
</section>

<section class="card sec" id="sec-ajuste">${cabSec('Desconto ou acréscimo')}
  <div class="campo">${seg('ajusteSinal', [[-1, 'Desconto'], [1, 'Acréscimo']], 'Desconto ou acréscimo')}</div>
  <div class="duas"><div class="campo"><span>Em</span>${seg('ajusteModo', [['valor', 'R$'], ['pct', '%']], 'Em reais ou em percentual')}</div>${inp('ajusteValor', 'Valor (R$)', 'number').replace('data-u="R$"', () => `data-u="${uniAj()}" id="uni-aj"`)}</div>
  <p class="dica" data-v="aj">${c.aj ? `${c.aj < 0 ? 'Desconto' : 'Acréscimo'} de ${moeda(Math.abs(c.aj))} no total` : 'Sem desconto nem acréscimo'}</p>
</section>

<section class="card sec resumo" id="tot">${totHtml(c)}</section>

<section class="card sec" id="sec-pagamento">${cabSec('Pagamento', '', `<span class="etq ${pgc}">${pgt}</span>`)}
  <h3 class="sub-t">Combinado com o cliente</h3>
  <p class="dica">Aparece no orçamento enviado.</p>
  <label class="campo"><span>Forma de pagamento</span>${sel('pagForma', [['', '— não definida —'], ...Object.entries(FORMAS_PAG)])}</label>
  ${o.pagForma === 'credito' ? `<div class="duas">${inp('pagParcelas', 'Parcelas', 'number')}${inp('pagTotalCartao', 'Total no cartão (R$)', 'number')}</div><p class="dica">Total no cartão em branco = total do pedido.</p><div id="parc">${parcHtml(c)}</div>` : ''}
  ${ta('condicoes', 'Condições de pagamento (ex.: 50% de entrada)')}
  <h3 class="sub-t sep">Recebimentos</h3>
  ${o.id ? `<div class="barra-pag" aria-hidden="true"><i style="width:${pct}%"></i></div>
  <div class="kpis mini"><div><span>Recebido</span><b>${moeda(pago)}</b></div>${prevd ? `<div><span>Previsto</span><b>${moeda(prevd)}</b></div>` : ''}<div><span>Saldo</span><b data-v="saldo">${moeda(Math.max(0, c.total - pago))}</b></div></div>
  ${st.recs.map(r => `<div class="linha item" data-rec="${r.id}" role="button" tabindex="0"><span>${moeda(r.valor)}<small>${r.status === 'recebido' ? 'Recebido em ' + data(r.dataRecebida) : 'Vence em ' + data(r.vencimento)} · ${esc(Fin.rotForma(r))}</small></span><span class="etq ${r.status === 'recebido' ? 'pg-pago' : 'pg-parcial'}">${r.status === 'recebido' ? 'Recebido' : 'Previsto'}</span></div>`).join('') || '<p class="vazio-s">Nenhum pagamento registrado.</p>'}
  <button class="btn add" data-a="pagar">+ Registrar pagamento</button>` : '<p class="vazio-s">Escolha o cliente para registrar pagamentos.</p>'}
</section>

<section class="card sec" id="sec-condicoes">${cabSec('Condições e observações')}
  ${inp('garantiaDias', 'Garantia (dias após a conclusão)', 'number')}${ta('obs', 'Observações')}
</section>

<section class="sec acoes-ped">
  <button class="btn" data-a="salvar">Salvar pedido</button><p class="dica centro">O pedido também é salvo sozinho a cada mudança.</p>
  ${o.id ? `${o.servicoId ? `<a class="btn sec" href="#/servico?id=${o.servicoId}">Ver serviço</a>` : ''}<a class="btn sec" href="#/orcamento-doc?id=${o.id}">Enviar orçamento para o cliente</a>
  <details class="mais-acoes"><summary>Mais opções</summary><button class="btn sec" data-a="modelo">Salvar como modelo recorrente</button><button class="btn sec" data-a="dup">Duplicar</button>${o.status === 'cancelado' ? '<button class="btn" data-a="restaurar">Restaurar pedido</button><button class="btn perigo" data-a="delDef">Excluir definitivamente</button>' : '<button class="btn perigo" data-a="del">Excluir pedido</button>'}</details>` : ''}
</section>`;
      if (sitPintada !== o.status) { sitPintada = o.status; el.querySelector('.prog').classList.add('anda'); }
      scrollTo(0, y);
      // barra de seções: fica logo abaixo do topo (que flutua, por isso a margem entra na conta) e marca a seção visível
      const topo = document.querySelector('.topo');
      el.style.setProperty('--topo-h', topo ? topo.offsetHeight + parseFloat(getComputedStyle(topo).top) + 8 + 'px' : '0px');
      if (espiao) espiao.disconnect();
      if ('IntersectionObserver' in window) {
        const bts = Object.fromEntries([...el.querySelectorAll('[data-ir]')].map(b => [b.dataset.ir, b]));
        espiao = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; const k = e.target.id.slice(4);
          Object.values(bts).forEach(b => b.classList.toggle('on', b === bts[k])); const b = bts[k], nv = b?.parentElement; if (nv) nv.scrollTo({ left: b.offsetLeft - (nv.clientWidth - b.offsetWidth) / 2 }); }), { rootMargin: '-40% 0px -55% 0px' });
        SECOES.forEach(([k]) => { const s = el.querySelector('#sec-' + k); if (s) espiao.observe(s); });
      }
    }

    const abrirAt = async i => {
      const a = i == null ? null : st.ats[i];
      if (a) {
        const v = await Cad.fichaComFotos(a.descricao, `<p>${esc(tNome[a.tipoServicoId] || '')} · ${esc(exMap[a.executorId]?.nome || '')}</p><p><b>${moeda(a.valor)}</b></p>`, a, [['editar', 'Editar', 'sec'], ['excluir', 'Excluir', 'perigo']], () => gravar(), 'Fotos do local onde será executado');
        if (v === 'fotos') return pinta();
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
        const v = await Cad.fichaComFotos(m.item, `<p>${m.qtd} ${esc(m.unidade)} × ${moeda(m.preco)} = <b>${moeda(m.qtd * m.preco)}</b></p><p class="dica">As fotos do material aparecem no orçamento enviado ao cliente.</p>`, m, [['editar', 'Editar', 'sec'], ['excluir', 'Excluir', 'perigo']], () => gravar(), 'Fotos do material');
        if (v === 'fotos') return pinta();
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
      if (k === 'pagForma' && t.value === 'credito' && !st.o.pagParcelas) st.o.pagParcelas = 1;
      if (k === 'clienteId') await recarregar();
      if (['fornecedor', 'clienteId', 'pagForma', 'status', 'prioridade'].includes(k)) pinta(); else pintaTot();
      await gravar();
      if (k === 'status' && ['aprovado', 'execucao', 'concluido'].includes(t.value) && !st.o.servicoId && st.o.id && await confirmar(t.value === 'aprovado' ? 'Criar o serviço a partir deste pedido aprovado?'
        : `Este pedido ainda não tem serviço. Criar o serviço agora?${t.value === 'concluido' ? ' Depois toque em “Concluir serviço” para registrar a data e a garantia.' : ''}`, 'Criar serviço')) {
        const sid = await Srv.criarDeOrcamento(st); await gravar(); location.hash = '#/servico?id=' + sid;
      }
    };
    el.oninput = e => { const k = e.target.dataset.k; if (k !== 'pagParcelas' && k !== 'pagTotalCartao') return; st.o[k] = e.target.value === '' ? null : Number(e.target.value); pintaTot(); };
    el.onclick = async e => {
      const ir = e.target.closest('[data-ir]');
      if (ir) { const sx = el.querySelector('#sec-' + ir.dataset.ir); if (sx) sx.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); return; }
      const et = e.target.closest('[data-etapa]');
      if (et) { const sl = el.querySelector('[data-k="status"]'); if (sl.value === et.dataset.etapa) return; sl.value = et.dataset.etapa; sl.dispatchEvent(new Event('change', { bubbles: true })); return; }
      const b = e.target.closest('[data-a]');
      if (!b) { const a = e.target.closest('[data-at]'), m = e.target.closest('[data-mat]'), rr = e.target.closest('[data-rec]'), vi = e.target.closest('[data-vid]'); if (vi) { if (await Agenda.abrir(+vi.dataset.vid)) { await recarregar(); pinta(); } return; } if (a) abrirAt(+a.dataset.at); else if (m) abrirMat(+m.dataset.mat); else if (rr) abrirRec(+rr.dataset.rec); return; }
      const a = b.dataset.a, i = +b.dataset.i;
      if (a === 'addAt') abrirAt(null);
      else if (a === 'visita') { if (await Agenda.nova({ clienteId: st.o.clienteId, orcamentoId: st.o.id, servicoId: st.o.servicoId || '' })) { await recarregar(); pinta(); } }
      else if (a === 'pagar') salvarRec(null, 'Registrar pagamento');
      else if (a === 'addMat') abrirMat(null);
      else if (a === 'pq') pesquisar(i);
      else if (a === 'addCat') {
        const cat = (await DB.todos('materiais')).sort(porNome); if (!cat.length) return toast('O catálogo está vazio. Cadastre em Mais → Materiais.');
        const r = await formulario('Material do catálogo', [{ nome: 'id', rotulo: 'Material', tipo: 'select', opcoes: cat.map(x => [x.id, `${x.nome} (${x.unidade})`]) }, { nome: 'qtd', rotulo: 'Quantidade', tipo: 'number', padrao: 1, obrig: true }]);
        if (r) { const x = cat.find(c => c.id == r.id); st.mats.push({ materialId: x.id, item: x.nome, unidade: x.unidade, qtd: r.qtd, preco: x.ultimoPreco || 0, precoCotado: x.ultimoPreco ?? null, ...(x.fotos?.length ? { fotos: [...x.fotos] } : {}) }); await mudou(); }
      }
      else if (a === 'novoCli') {
        const r = await formulario('Novo cliente', [{ nome: 'nome', rotulo: 'Nome', obrig: true }, { nome: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel' }, { nome: 'endereco', rotulo: 'Endereço', tipo: 'textarea' }]);
        if (r) { r.id = await DB.salvar('clientes', r); clientes.push(r); clientes.sort(porNome); st.o.clienteId = r.id; await mudou(); }
      }
      else if (a === 'salvar') { if (!st.o.clienteId) return toast('Escolha o cliente primeiro.'); await gravar(); toast('Pedido salvo.'); pinta(); }
      else if (a === 'modelo') {
        const r = await formulario('Pedido recorrente', [{ nome: 'nome', rotulo: 'Nome do modelo', obrig: true, padrao: st.o.descricao }, { nome: 'periodoQtd', rotulo: 'Repetir a cada', tipo: 'number', padrao: 6, obrig: true },
          { nome: 'periodoUn', rotulo: 'Unidade', tipo: 'select', opcoes: [['dias', 'dias'], ['meses', 'meses'], ['anos', 'anos']], padrao: 'meses' }, { nome: 'proxima', rotulo: 'Próxima data', tipo: 'date', padrao: addPeriodo(hoje(), 6, 'meses'), obrig: true }]);
        if (!r) return; const o = st.o, strip = ({ id, orcamentoId, ...x }) => x;
        await DB.salvar('modelosOrcamento', { ...r, ativo: true, clienteId: o.clienteId, descricao: o.descricao, fornecedor: o.fornecedor, garantiaDias: o.garantiaDias, condicoes: o.condicoes, obs: o.obs,
          ajusteSinal: o.ajusteSinal, ajusteModo: o.ajusteModo, ajusteValor: o.ajusteValor, pagForma: o.pagForma, pagParcelas: o.pagParcelas, atividades: st.ats.map(strip), materiais: st.mats.map(strip) });
        toast('Modelo criado. Veja em Mais → Pedidos recorrentes.');
      }
      else if (a === 'dup') { if (await confirmar('Criar uma cópia deste pedido (situação Orçamento)?', 'Duplicar')) location.hash = '#/orcamento?id=' + await criar(st.o, st.ats, st.mats); }
      else if (a === 'del') { // não apaga: marca como Cancelado (só aparece no filtro "Cancelado")
        const sv = st.o.servicoId ? await DB.obter('servicos', st.o.servicoId) : null;
        if (sv && sv.status !== 'cancelado') return toast('Este pedido tem um serviço ativo. Cancele o serviço antes de excluir o pedido.');
        if (!await confirmar(`Excluir o pedido ${st.o.numero}? Ele será marcado como “Cancelado” e só aparecerá ao filtrar por essa situação.`, 'Excluir', true)) return;
        st.o.statusAntesCancelar = st.o.status; st.o.status = 'cancelado'; st.o.dataCancelamento = hoje(); await gravar();
        toast('Pedido marcado como Cancelado.'); location.hash = '#/orcamentos';
      }
      else if (a === 'restaurar') {
        st.o.status = st.o.statusAntesCancelar && st.o.statusAntesCancelar !== 'cancelado' ? st.o.statusAntesCancelar : 'rascunho'; delete st.o.statusAntesCancelar; st.o.dataCancelamento = null;
        await gravar(); toast('Pedido restaurado como “' + STATUS[st.o.status] + '”.'); pinta();
      }
      else if (a === 'delDef') {
        if (st.o.servicoId) return toast('Este pedido já virou serviço e não pode ser excluído definitivamente.');
        const rr = await recsDoPedido(st.o);
        if (!await confirmar(`Excluir DEFINITIVAMENTE o pedido ${st.o.numero}? Esta ação não pode ser desfeita.${rr.length ? ` Os ${rr.length} pagamento(s) lançado(s) nele também serão apagados.` : ''}`, 'Excluir definitivamente', true)) return;
        for (const r of rr) await DB.excluir('recebimentos', r.id);
        for (const s of ['orcamentoAtividades', 'orcamentoMateriais']) for (const x of await DB.porIndice(s, 'orcamentoId', st.o.id)) await DB.excluir(s, x.id);
        await DB.excluir('orcamentos', st.o.id); location.hash = '#/orcamentos';
      }
    };
    await recarregar(); pinta();
  }

  // ---------- orçamento simplificado (cliente): sem nenhum dado de repasse
  async function doc(el) {
    const st = await carregar(idDe()); if (!st.o) return el.innerHTML = '<div class="alerta">Orçamento não encontrado.</div>';
    const { o, ats, mats } = st, cl = (await DB.obter('clientes', o.clienteId)) || {}, c = calcular(o, ats, mats), e = App.cfg, forn = o.fornecedor;
    const mostra = forn === 'marceneiro' && mats.length, pg = pagTexto(o, c.total);
    const txt = [`*Orçamento ${o.numero}*${e.empresaNome ? ' - ' + e.empresaNome : ''}`, `Cliente: ${cl.nome || ''}`, o.descricao, '', '*Serviços*', ...ats.map(a => `• ${a.descricao}: ${moeda(a.valor)}`),
      ...(mostra ? ['', '*Materiais*', ...mats.map(m => `• ${m.item} (${m.qtd} ${m.unidade}): ${moeda(m.qtd * m.preco)}`)] : []), '', `*Total: ${moeda(c.total)}*`, `Válido até ${data(o.validade)}`,
      pg ? 'Forma de pagamento: ' + pg : '', o.condicoes ? 'Condições: ' + o.condicoes : '', o.garantiaDias ? `Garantia: ${o.garantiaDias} dias` : '', e.empresaRodape].filter(x => x != null && x !== '').join('\n');
    const wa = (cl.telefone ? Cad.zap(cl.telefone) : 'https://wa.me/') + '?text=' + encodeURIComponent(txt);
    const tab = (cab, linhas) => `<table><tr>${cab.map((h, i) => `<th class="${i ? 'd' : ''}">${h}</th>`).join('')}</tr>${linhas.map(l => `<tr>${l.map((x, i) => `<td class="${i ? 'd' : ''}">${x}</td>`).join('')}</tr>`).join('')}</table>`;
    el.innerHTML = `<div class="no-print"><a class="btn sec" href="#/orcamento?id=${o.id}">← Voltar ao pedido</a></div>
<article class="doc" style="margin-top:12px">
  <div style="display:flex;gap:12px;align-items:center">${e.empresaLogo ? `<img src="${e.empresaLogo}" alt="" style="max-height:64px;max-width:120px">` : ''}<div><b style="font-size:1.15rem">${esc(e.empresaNome || 'Orçamento')}</b><br>${esc(e.empresaTel || '')}</div></div>
  <h2 style="margin-top:16px">Orçamento nº ${o.numero}</h2>
  <p>Data: ${data(o.data)} · Válido até: <b>${data(o.validade)}</b></p>
  <p><b>Cliente:</b> ${esc(cl.nome || '')}${cl.endereco ? '<br>' + esc(cl.endereco).replace(/\n/g, '<br>') : ''}</p>
  ${o.descricao ? `<p>${esc(o.descricao)}</p>` : ''}
  <h3>Serviços</h3>${tab(['Descrição', 'Valor'], ats.map(a => [esc(a.descricao), moeda(a.valor)]))}
  ${mostra ? `<h3>Materiais</h3>${tab(['Item', 'Qtd', 'Unit.', 'Total'], mats.map(m => [esc(m.item), `${m.qtd} ${esc(m.unidade)}`, moeda(m.preco), moeda(m.qtd * m.preco)]))}` : ''}
  ${mats.some(m => m.fotos?.length) ? `<h3>Fotos dos materiais</h3>${mats.filter(m => m.fotos?.length).map(m => `<div class="doc-foto"><b>${esc(m.item)}</b>${App.galeria(m.fotos)}</div>`).join('')}` : ''}
  ${forn === 'cliente' && mats.length ? `<h3>Materiais fornecidos pelo cliente</h3><p>${mats.map(m => `${esc(m.item)} (${m.qtd} ${esc(m.unidade)})`).join('; ')}</p>` : ''}
  ${c.aj ? `<p class="d">${c.aj < 0 ? 'Desconto' : 'Acréscimo'}: ${moeda(c.aj)}</p>` : ''}
  <p class="d" style="font-size:1.25rem"><b>Total: ${moeda(c.total)}</b></p>
  ${pg ? `<p><b>Forma de pagamento:</b> ${esc(pg)}</p>` : ''}${o.condicoes ? `<p><b>Condições:</b> ${esc(o.condicoes)}</p>` : ''}${o.garantiaDias ? `<p><b>Garantia:</b> ${o.garantiaDias} dias após a conclusão.</p>` : ''}${o.obs ? `<p><b>Obs.:</b> ${esc(o.obs)}</p>` : ''}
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
    el.innerHTML = `<p class="dica">Para criar um modelo, abra um pedido e toque em “Salvar como modelo recorrente”. Quando a data chegar, o sistema sugere o orçamento aqui e na tela Início.</p><div class="card">${ms.map(m => `<div class="linha" data-id="${m.id}" role="button" tabindex="0" style="cursor:pointer"><span>${esc(m.nome)}<small>${esc(nome[m.clienteId] || '?')} · a cada ${m.periodoQtd} ${m.periodoUn} · próxima ${data(m.proxima)}${m.ativo ? '' : ' · inativo'}</small></span><b>${m.ativo && m.proxima <= lim ? 'Sugerido' : '›'}</b></div>`).join('') || '<div class="vazio">Nenhum modelo ainda.</div>'}</div>`;
    el.onclick = async e => {
      const row = e.target.closest('[data-id]'); if (!row) return;
      const m = ms.find(x => x.id == row.dataset.id);
      const v = await Cad.ficha(m.nome, `<p>${esc(nome[m.clienteId] || '')}<br>A cada ${m.periodoQtd} ${m.periodoUn}. Próxima: <b>${data(m.proxima)}</b></p><p>${m.atividades.length} serviço(s), ${m.materiais.length} material(is).</p>`,
        [['gerar', 'Gerar pedido (situação Orçamento)', ''], ['adiar', 'Adiar 7 dias', 'sec'], ['editar', 'Editar', 'sec'], ['excluir', 'Excluir', 'perigo']]);
      if (v === 'gerar') {
        const { clienteId, descricao, fornecedor, garantiaDias, condicoes, obs, ajusteSinal, ajusteModo, ajusteValor, pagForma, pagParcelas } = m;
        const novoId = await criar({ clienteId, descricao, fornecedor, garantiaDias, condicoes, obs, ajusteSinal, ajusteModo, ajusteValor, pagForma, pagParcelas, modeloOrigemId: m.id }, m.atividades, m.materiais);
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

  // Tela inicial: pedidos em aberto com as cores da situação
  App.blocosInicio?.push(async () => {
    await expirar();
    const [os, cs, ats, mats, vs] = await Promise.all(['orcamentos', 'clientes', 'orcamentoAtividades', 'orcamentoMateriais', 'visitas'].map(s => DB.todos(s))), nome = Object.fromEntries(cs.map(c => [c.id, c.nome]));
    const l = ordenar(os.filter(o => ['rascunho', 'enviado', 'aprovado', 'execucao'].includes(o.status)).map(o => ({ o, prio: prioDe(o), visita: proxVisita(vs, o.id, o.servicoId),
      valor: calcular(o, ats.filter(a => a.orcamentoId === o.id), mats.filter(m => m.orcamentoId === o.id)).total })),
      'inicio', (a, b) => FLUXO.indexOf(b.o.status) - FLUXO.indexOf(a.o.status) || a.o.numero.localeCompare(b.o.numero));
    return `<div class="card"><h2>Pedidos em aberto</h2>${seletorOrdem('inicio')}${dicaPrio() ? '' : '<p class="dica">Toque na estrela para mudar a prioridade.</p>'}${l.slice(0, 8).map(({ o, visita, valor }) => `<a class="linha ped s-${o.status}" href="#/orcamento?id=${o.id}"><span><span class="nm">${esc(nome[o.clienteId] || '?')}</span><small>${esc(o.descricao || '')}${txtVisita(visita)}</small><span class="etq st">${ETAPA[o.status]}</span> ${etqPrio(o, true)}${miniProg(o.status)}</span><span><b>${moeda(valor)}</b><span class="num">${o.numero}</span></span></a>`).join('') || '<p class="dica">Nenhum pedido em aberto.</p>'}
${l.length > 8 ? `<a class="btn mini sec" href="#/orcamentos">Ver todos (${l.length})</a>` : ''}</div>`;
  });

  // toque na estrela de prioridade (tela inicial): escolhe a prioridade sem abrir o pedido
  if (typeof document !== 'undefined') document.addEventListener('click', async e => {
    const b = e.target.closest('[data-prio]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    try { localStorage.setItem('dica-prio', '1'); } catch (_) {}
    const o = await DB.obter('orcamentos', +b.dataset.prio); if (!o) return;
    const v = await Cad.ficha(`Prioridade do pedido ${o.numero}`, '<p class="dica">Os pedidos em aberto da tela inicial são mostrados nesta ordem: Urgente, Alta, Normal e Baixa.</p>',
      PRIO_ORD.map(k => [k, (prioDe(o) === k ? '✓ ' : '') + PRIO[k], prioDe(o) === k ? '' : 'sec']));
    if (PRIO[v] && v !== prioDe(o)) { o.prioridade = v; await DB.salvar('orcamentos', o); toast('Prioridade: ' + PRIO[v] + '.'); App.ir(); }
  }, true);

  App.provedoresLembrete.push(async () => {
    await expirar(); const out = [], lim = addDias(hoje(), 3);
    for (const o of await DB.todos('orcamentos')) if (o.status === 'enviado' && o.validade <= lim) out.push({ texto: `O pedido ${o.numero} vence em ${data(o.validade)}.`, href: '#/orcamento?id=' + o.id, acao: 'Abrir' });
    for (const m of await DB.todos('modelosOrcamento')) if (m.ativo && m.proxima <= addDias(hoje(), 7)) out.push({ texto: `Sugestão de pedido recorrente: “${m.nome}” (${data(m.proxima)}).`, href: '#/modelos', acao: 'Ver' });
    return out;
  });
  App.rota('orcamentos', { titulo: 'Pedidos', render: lista });
  App.rota('orcamento', { titulo: 'Pedido', nav: 'orcamentos', render: editor });
  App.rota('orcamento-doc', { titulo: 'Orçamento para o cliente', nav: 'orcamentos', render: doc });
  App.rota('modelos', { titulo: 'Pedidos recorrentes', render: modelos });
  return { PRIO, prioDe, ordenar, seletorOrdem, proxVisita, txtVisita, etqPrio, progresso, miniProg, FLUXO, pagTexto, parcelas, FORMAS_PAG, formAtividade, calcular, carregar, STATUS, STT, FORN, criar, addDias, addPeriodo };
})();
