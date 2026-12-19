// Compras de materiais: fornecedores, cotação de preços entre fornecedores e registro da compra.
// Fluxo: Em cotação → Comprada (gera a despesa, ligada ao serviço se houver) → Recebida. Pode ser cancelada.
const Comp = (() => {
  const { esc, moeda, data, toast, confirmar, formulario, hoje } = App;
  const ST = { cotacao: 'Em cotação', comprada: 'Comprada', recebida: 'Recebida', cancelada: 'Cancelada' };
  const FORMAS = [['pix', 'Pix'], ['dinheiro', 'Dinheiro'], ['cartao', 'Cartão'], ['boleto', 'Boleto'], ['transferencia', 'Outros (transferência etc.)']];
  const soma = a => a.reduce((x, y) => x + y, 0), arred = v => Math.round(v * 100) / 100;
  const porNome = (a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR');
  const mapa = l => Object.fromEntries(l.map(x => [x.id, x]));
  const param = k => new URLSearchParams(location.hash.split('?')[1] || '').get(k);
  const L = (r, v, b) => `<div class="linha"><span>${r}</span>${b ? `<b>${v}</b>` : `<span>${v}</span>`}</div>`;
  const rotulo = c => 'C' + String(c.id).padStart(3, '0');
  // total de uma cotação: soma(qtd × preço do item) + frete
  const totalCot = (c, q) => arred(soma(c.itens.map((it, i) => (+it.qtd || 0) * (+q.precos[i] || 0))) + (+q.frete || 0));
  const completa = (c, q) => c.itens.every((_, i) => q.precos[i] != null && q.precos[i] !== '');
  // depois de comprada vale o que foi pago (pode ter desconto); antes, o total da cotação escolhida ou os preços de referência
  const valorCompra = c => (c.status === 'comprada' || c.status === 'recebida') && c.valorPago != null ? c.valorPago : c.cotacoes[c.escolhida] ? totalCot(c, c.cotacoes[c.escolhida]) : arred(soma(c.itens.map(it => (+it.qtd || 0) * (+it.preco || 0))));

  // ---------- fornecedores (cadastro)
  const fornecedores = Cad.crud({
    store: 'fornecedores', novo: 'Novo fornecedor', vazio: 'Nenhum fornecedor ainda. Toque em “Novo fornecedor”.',
    busca: f => [f.nome, f.contato, f.telefone, f.produtos].join(' '),
    linha: f => [f.nome, [f.produtos, f.telefone].filter(Boolean).join(' · '), f.ativo === false ? 'Inativo' : ''],
    campos: [{ nome: 'nome', rotulo: 'Nome do fornecedor', obrig: true }, { nome: 'contato', rotulo: 'Pessoa de contato' }, { nome: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel' },
      { nome: 'email', rotulo: 'E-mail', tipo: 'email' }, { nome: 'produtos', rotulo: 'O que fornece (ex.: MDF, ferragens)' }, { nome: 'endereco', rotulo: 'Endereço', tipo: 'textarea' },
      { nome: 'documento', rotulo: 'CNPJ/CPF (opcional)' }, { nome: 'prazo', rotulo: 'Prazo de entrega habitual' }, { nome: 'obs', rotulo: 'Observações', tipo: 'textarea' }, { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: true }],
    corpo: async f => {
      const cs = (await DB.porIndice('compras', 'fornecedorId', f.id)).filter(c => c.status !== 'cancelada' && c.status !== 'cotacao');
      const lin = (r, v) => v ? `<div class="linha"><span><small>${r}</small>${esc(v)}</span></div>` : '';
      return lin('Contato', f.contato) + lin('Telefone', f.telefone) + lin('E-mail', f.email) + lin('Fornece', f.produtos) + lin('Endereço', f.endereco) + lin('CNPJ/CPF', f.documento) + lin('Prazo habitual', f.prazo) + lin('Observações', f.obs) +
        `<p><b>${cs.length} compra(s)</b>${cs.length ? ' · ' + moeda(soma(cs.map(valorCompra))) : ''}</p>` +
        (f.telefone ? `<a class="btn" target="_blank" rel="noopener" href="${Cad.zap(f.telefone)}">Chamar no WhatsApp</a>` : '');
    },
    bloqueio: async f => (await DB.porIndice('compras', 'fornecedorId', f.id)).length || (await DB.todos('compras')).some(c => c.cotacoes.some(q => q.fornecedorId === f.id))
      ? 'Este fornecedor já tem compras ou cotações. Em vez de excluir, edite e desmarque “Ativo”.' : null
  });
  async function novoFornecedor() {
    const r = await formulario('Novo fornecedor', [{ nome: 'nome', rotulo: 'Nome do fornecedor', obrig: true }, { nome: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel' }, { nome: 'produtos', rotulo: 'O que fornece' }]);
    if (!r) return null; r.ativo = true; r.id = await DB.salvar('fornecedores', r); toast('Fornecedor cadastrado.'); return r;
  }

  // ---------- lista de compras
  let filtro = '';
  async function lista(el) {
    const [cs, fs, ss, cl] = await Promise.all(['compras', 'fornecedores', 'servicos', 'clientes'].map(s => DB.todos(s))), fm = mapa(fs), sm = mapa(ss), cm = mapa(cl);
    const l = cs.filter(c => !filtro || c.status === filtro).sort((a, b) => (b.data || '').localeCompare(a.data || '') || b.id - a.id);
    el.innerHTML = `<a class="btn" href="#/compra">Nova compra / cotação</a><div class="acoes"><a class="btn sec" href="#/fornecedores">Fornecedores</a><a class="btn sec" href="#/materiais">Materiais</a></div>
<div class="chips wrap" style="margin-top:12px">${[['', 'Todas'], ...Object.entries(ST)].map(([k, t]) => `<button class="chip c-${k || 'todas'} ${filtro === k ? 'on' : ''}" data-f="${k}">${t} <b>${k ? cs.filter(c => c.status === k).length : cs.length}</b></button>`).join('')}</div>
<div class="card" style="margin-top:12px">${l.map(c => { const s = sm[c.servicoId], f = fm[c.fornecedorId];
      return `<a class="linha" href="#/compra?id=${c.id}"><span>${rotulo(c)} · ${esc(f ? f.nome : c.cotacoes.length + ' cotação(ões)')}<small>${data(c.data)} · ${c.itens.length} item(ns)${s ? ' · Serviço ' + esc(Srv.rotulo(s)) + ' · ' + esc(cm[s.clienteId]?.nome || '') : ''}</small><span class="etq cst-${c.status}">${ST[c.status]}</span></span><b>${moeda(valorCompra(c))}</b></a>`; }).join('')
      || `<div class="vazio">${cs.length ? 'Nenhuma compra nesta situação.' : 'Nenhuma compra ainda. Toque em “Nova compra / cotação”.'}</div>`}</div>
<p class="dica">Monte a lista de materiais, registre o preço de cada fornecedor e compare. Ao registrar a compra, o valor entra em Despesas (e no custo do serviço, se houver).</p>`;
    el.onclick = e => { const b = e.target.closest('[data-f]'); if (b) { filtro = b.dataset.f; lista(el); } };
  }

  // ---------- editor da compra
  async function editor(el) {
    const id = +param('id') || null;
    let c = id ? await DB.obter('compras', id) : null;
    if (id && !c) return el.innerHTML = '<div class="alerta">Compra não encontrada.</div>';
    const [ss, cl, cat] = await Promise.all([DB.todos('servicos'), DB.todos('clientes'), DB.todos('materiais')]), cm = mapa(cl), sm = mapa(ss);
    let fs = await DB.todos('fornecedores'), fm = mapa(fs);
    if (!c) { // nova: pode vir de um serviço (?servico=ID), já com os materiais dele
      const sid = +param('servico') || null, s = sm[sid];
      c = { data: hoje(), status: 'cotacao', servicoId: s ? s.id : null, itens: (s?.materiais || []).map(m => ({ item: m.item, unidade: m.unidade, qtd: m.qtd, preco: m.preco || null })), cotacoes: [], escolhida: null, fornecedorId: null, obs: '' };
    }
    const gravar = async () => { c.id = await DB.salvar('compras', c); if (!param('id')) try { history.replaceState(history.state, '', '#/compra?id=' + c.id); } catch (_) {} };
    const editavel = () => c.status === 'cotacao';
    const opSrv = ss.filter(s => s.status === 'andamento' || s.id === c.servicoId).sort((a, b) => b.id - a.id).map(s => [s.id, `${Srv.rotulo(s)} · ${cm[s.clienteId]?.nome || ''}${s.descricao ? ' · ' + s.descricao : ''}`]);

    function pinta() {
      const y = scrollY, ed = editavel(), qs = c.cotacoes.map((q, j) => ({ q, j, t: totalCot(c, q), ok: completa(c, q) }));
      const validas = qs.filter(x => x.ok), menor = validas.length ? Math.min(...validas.map(x => x.t)) : null;
      // menor preço de cada item entre os fornecedores
      const minItem = c.itens.map((_, i) => { const v = c.cotacoes.map(q => q.precos[i]).filter(p => p != null && p !== ''); return v.length ? Math.min(...v.map(Number)) : null; });
      const tabela = c.cotacoes.length && c.itens.length ? `<div class="tabx"><table class="cmp"><tr><th>Item</th>${qs.map(({ q, j }) => `<th class="${c.escolhida === j ? 'esc' : ''}">${esc(fm[q.fornecedorId]?.nome || '?')}</th>`).join('')}</tr>
${c.itens.map((it, i) => `<tr><td>${esc(it.item)}<br><small>${it.qtd} ${esc(it.unidade || '')}</small></td>${qs.map(({ q, j }) => { const p = q.precos[i], tem = p != null && p !== '';
        return `<td class="${tem && +p === minItem[i] && c.cotacoes.length > 1 ? 'min' : ''} ${c.escolhida === j ? 'esc' : ''}">${tem ? moeda(p) + `<br><small>${moeda(p * (+it.qtd || 0))}</small>` : '<small>sem preço</small>'}</td>`; }).join('')}</tr>`).join('')}
<tr><td>Frete</td>${qs.map(({ q, j }) => `<td class="${c.escolhida === j ? 'esc' : ''}">${moeda(q.frete || 0)}</td>`).join('')}</tr>
<tr class="tot"><td>Total</td>${qs.map(({ j, t, ok }) => `<td class="${ok && t === menor && qs.length > 1 ? 'min' : ''} ${c.escolhida === j ? 'esc' : ''}">${moeda(t)}${ok ? '' : '<br><small>incompleta</small>'}</td>`).join('')}</tr>
<tr><td>Prazo</td>${qs.map(({ q, j }) => `<td class="${c.escolhida === j ? 'esc' : ''}"><small>${esc(q.prazo || '-')}</small></td>`).join('')}</tr></table></div>
<p class="dica">Em verde, o menor preço. ${ed ? 'Toque no nome de um fornecedor abaixo para editar a cotação ou escolhê-la.' : ''}</p>` : '';
      const fNome = fm[c.fornecedorId]?.nome;
      el.innerHTML = `<div class="card"><h2>${c.id ? 'Compra ' + rotulo(c) : 'Nova compra'} <span class="etq cst-${c.status}">${ST[c.status]}</span></h2>
  <div class="cprog">${['cotacao', 'comprada', 'recebida'].map((k, i, a) => `<span class="${a.indexOf(c.status) >= i ? 'on' : ''} ${c.status === k ? 'at' : ''}">${i + 1}. ${ST[k]}</span>`).join('')}</div>
  <label class="campo"><span>Data</span><input type="date" data-k="data" value="${esc(c.data || '')}"></label>
  <label class="campo"><span>Para qual serviço (opcional)</span><select data-k="servicoId"><option value="">Estoque / uso geral da oficina</option>${opSrv.map(([v, t]) => `<option value="${v}" ${c.servicoId == v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
  <label class="campo"><span>Observações</span><textarea data-k="obs" rows="2">${esc(c.obs || '')}</textarea></label></div>
<div class="card"><h2>1. Materiais a comprar</h2>
  ${c.itens.map((it, i) => `<div class="linha" ${ed ? `data-it="${i}" role="button" tabindex="0" style="cursor:pointer"` : ''}><span>${esc(it.item)}<small>${it.qtd} ${esc(it.unidade || '')}${it.preco ? ' · referência ' + moeda(it.preco) : ''}</small></span>${ed ? '<span>›</span>' : ''}</div>`).join('') || '<p class="dica">Nenhum material. Adicione os itens que vai cotar.</p>'}
  ${ed ? '<div class="acoes"><button class="btn sec" data-a="addIt">+ Item</button><button class="btn sec" data-a="addCat">+ Do catálogo</button></div>' : ''}</div>
<div class="card"><h2>2. Cotações dos fornecedores</h2>
  ${tabela}
  ${qs.map(({ q, j, t, ok }) => `<div class="linha cot ${c.escolhida === j ? 'escolhida' : ''}" ${ed ? `data-q="${j}" role="button" tabindex="0" style="cursor:pointer"` : ''}><span>${esc(fm[q.fornecedorId]?.nome || '?')}${c.escolhida === j ? ' <span class="etq cst-comprada">Escolhida</span>' : ''}<small>${data(q.data)}${q.prazo ? ' · entrega ' + esc(q.prazo) : ''}${q.frete ? ' · frete ' + moeda(q.frete) : ''}${ok ? '' : ' · faltam preços'}</small></span><b>${moeda(t)}</b></div>`).join('') || (c.itens.length ? '<p class="dica">Nenhuma cotação. Peça o preço a cada fornecedor e registre aqui.</p>' : '')}
  ${ed && c.itens.length ? '<button class="btn sec" data-a="addQ">+ Registrar cotação de um fornecedor</button>' : ''}
  ${ed && validas.length > 1 && c.escolhida == null ? '<button class="btn mini sec" style="margin-top:10px" data-a="menor">Escolher o menor preço</button>' : ''}</div>
<div class="card"><h2>3. Compra</h2>
  ${c.status === 'cotacao' ? (c.escolhida != null ? `${L('Fornecedor escolhido', esc(fm[c.cotacoes[c.escolhida].fornecedorId]?.nome || '?'))}${L('Valor da compra', moeda(valorCompra(c)), 1)}<button class="btn" data-a="comprar">Registrar compra e pagamento</button>`
    : `<p class="dica">Escolha uma cotação para registrar a compra.${c.itens.length && !c.cotacoes.length ? ' Se já comprou sem cotar, use o botão abaixo.' : ''}</p>${c.itens.length && !c.cotacoes.length ? '<button class="btn sec" data-a="direta">Compra direta (sem cotação)</button>' : ''}`)
    : `${L('Fornecedor', esc(fNome || '?'))}${L('Valor', moeda(valorCompra(c)), 1)}${L('Pago em', data(c.dataPagamento))}${L('Forma', esc(Fin.rotForma(c)))}${c.dataRecebimento ? L('Recebida em', data(c.dataRecebimento)) : ''}
    ${c.despesaId ? '<a class="btn mini sec" style="margin-top:10px" href="#/despesas">Ver em Despesas</a>' : ''}
    ${c.status === 'comprada' ? '<button class="btn" data-a="receber">Marcar material como recebido</button>' : ''}${c.status !== 'cancelada' ? '<button class="btn sec" data-a="reabrir">Desfazer compra (voltar para cotação)</button>' : ''}`}</div>
${c.servicoId && sm[c.servicoId] ? `<a class="btn sec" href="#/servico?id=${c.servicoId}">Ver serviço ${esc(Srv.rotulo(sm[c.servicoId]))}</a>` : ''}
${c.id ? (c.status === 'cotacao' ? '<button class="btn sec" data-a="cancelar">Cancelar</button>' : '') + (c.status === 'cotacao' || c.status === 'cancelada' ? '<button class="btn perigo" data-a="excluir">Excluir</button>' : '') : ''}`;
      scrollTo(0, y);
    }

    const formItem = async (it, base) => {
      const ini = it || base || {};
      const r = await formulario(it ? 'Editar item' : 'Novo item', [{ nome: 'item', rotulo: 'Material', obrig: true }, { nome: 'qtd', rotulo: 'Quantidade', tipo: 'number', obrig: true, padrao: 1 },
        { nome: 'unidade', rotulo: 'Unidade', tipo: 'select', opcoes: [...new Set([...Cad.unidades(), ini.unidade].filter(Boolean))].map(u => [u, u]) },
        { nome: 'preco', rotulo: 'Preço de referência (R$, opcional)', tipo: 'number' }], ini);
      return r ? { ...ini, ...r } : null;
    };
    const formCot = async q => { // uma cotação = um fornecedor com preço unitário de cada item
      let ini = q ? { fornecedorId: q.fornecedorId, data: q.data, frete: q.frete, prazo: q.prazo, obs: q.obs, ...Object.fromEntries(c.itens.map((_, i) => ['p' + i, q.precos[i]])) } : { data: hoje() };
      for (;;) {
        const ativos = fs.filter(f => f.ativo !== false || f.id === ini.fornecedorId).sort(porNome);
        const r = await formulario(q ? 'Editar cotação' : 'Cotação do fornecedor', [
          { nome: 'fornecedorId', rotulo: 'Fornecedor', tipo: 'select', opcoes: [['', '— escolha o fornecedor —'], ...ativos.map(f => [f.id, f.nome])] },
          { tipo: 'atalho', valor: 'novoF', rotulo: '+ Cadastrar novo fornecedor' },
          { nome: 'data', rotulo: 'Data da cotação', tipo: 'date', obrig: true },
          { tipo: 'secao', rotulo: 'Preço unitário de cada item (R$)' },
          ...c.itens.map((it, i) => ({ nome: 'p' + i, rotulo: `${it.item} (${it.qtd} ${it.unidade || ''})`, tipo: 'number' })),
          { nome: 'frete', rotulo: 'Frete (R$)', tipo: 'number' }, { nome: 'prazo', rotulo: 'Prazo de entrega (ex.: 3 dias)' }, { nome: 'obs', rotulo: 'Observação' }], ini);
        if (!r) return null;
        if (r.__atalho) { const n = await novoFornecedor(); delete r.__atalho; if (n) { fs = await DB.todos('fornecedores'); fm = mapa(fs); r.fornecedorId = n.id; } ini = r; continue; }
        if (!r.fornecedorId) { toast('Escolha o fornecedor.'); ini = r; continue; }
        return { fornecedorId: +r.fornecedorId, data: r.data, frete: r.frete || 0, prazo: r.prazo, obs: r.obs, precos: c.itens.map((_, i) => r['p' + i]) };
      }
    };
    // registra a compra: pagamento + despesa (categoria material) + preços no histórico de cotações do catálogo
    const comprar = async (fornecedorId, valor) => {
      const r = await formulario('Registrar compra', [
        { nome: 'valor', rotulo: 'Valor pago (R$)', tipo: 'number', obrig: true },
        { nome: 'dataPagamento', rotulo: 'Data da compra/pagamento', tipo: 'date', obrig: true },
        { nome: 'forma', rotulo: 'Forma de pagamento', tipo: 'select', opcoes: FORMAS },
        { nome: 'tipoCartao', rotulo: 'Tipo do cartão', tipo: 'select', opcoes: [['debito', 'Débito'], ['credito', 'Crédito']], padrao: 'debito', mostrarSe: 'forma', eq: 'cartao', grupo: true },
        { nome: 'parcelas', rotulo: 'Número de parcelas', tipo: 'number', padrao: 1, mostrarSe: 'tipoCartao', eq: 'credito', grupo: true }], { valor, dataPagamento: hoje(), forma: 'pix' });
      if (!r || !(r.valor > 0)) return false;
      const ct = r.forma === 'cartao', cr = ct && r.tipoCartao === 'credito';
      Object.assign(c, { status: 'comprada', fornecedorId, valorPago: arred(r.valor), dataPagamento: r.dataPagamento, forma: r.forma, tipoCartao: ct ? r.tipoCartao : null, parcelas: cr ? Math.max(1, Math.floor(r.parcelas || 1)) : null });
      await gravar();
      const f = fm[fornecedorId];
      c.despesaId = await DB.salvar('despesas', { ...(c.despesaId ? { id: c.despesaId } : {}), descricao: `Compra ${rotulo(c)} · ${f?.nome || ''}`, valor: c.valorPago, data: c.dataPagamento, categoria: 'material', servicoId: c.servicoId || null,
        forma: c.forma, tipoCartao: c.tipoCartao, parcelas: c.parcelas, fixa: false, compraId: c.id, obs: c.itens.map(it => `${it.item} (${it.qtd} ${it.unidade || ''})`).join(', ') });
      const q = c.cotacoes[c.escolhida];
      if (q) for (const [i, it] of c.itens.entries()) { // preço vira cotação no catálogo do material
        const p = q.precos[i]; if (p == null || p === '') continue;
        let m = it.materialId ? cat.find(x => x.id === it.materialId) : cat.find(x => x.nome.toLowerCase() === it.item.toLowerCase());
        if (!m) { m = { nome: it.item, unidade: it.unidade, ultimoPreco: null }; m.id = await DB.salvar('materiais', m); cat.push(m); }
        it.materialId = m.id; await DB.salvar('cotacoes', { materialId: m.id, data: q.data || hoje(), site: f?.nome || 'Fornecedor', fornecedorId, preco: +p, obs: 'Compra ' + rotulo(c) }); await Cad.recalcular(m.id);
      }
      await gravar(); toast('Compra registrada e lançada em Despesas.'); return true;
    };

    el.onchange = async e => {
      const k = e.target.dataset.k; if (!k) return;
      c[k] = k === 'servicoId' ? (e.target.value ? +e.target.value : null) : e.target.value;
      if (c.despesaId && (k === 'servicoId')) { const d = await DB.obter('despesas', c.despesaId); if (d) { d.servicoId = c.servicoId; await DB.salvar('despesas', d); } }
      await gravar();
    };
    el.onclick = async e => {
      const t = e.target, it = t.closest('[data-it]'), q = t.closest('[data-q]'), a = t.closest('[data-a]')?.dataset.a;
      if (it) {
        const i = +it.dataset.it, v = await Cad.ficha(c.itens[i].item, `<p>${c.itens[i].qtd} ${esc(c.itens[i].unidade || '')}</p>`, [['editar', 'Editar', ''], ['excluir', 'Remover', 'perigo']]);
        if (v === 'editar') { const o = await formItem(c.itens[i]); if (o) c.itens[i] = o; else return; }
        else if (v === 'excluir') { c.itens.splice(i, 1); c.cotacoes.forEach(x => x.precos.splice(i, 1)); }
        else return;
        await gravar(); return pinta();
      }
      if (q) {
        const j = +q.dataset.q, x = c.cotacoes[j];
        const v = await Cad.ficha(fm[x.fornecedorId]?.nome || 'Cotação', `<p>${data(x.data)} · total <b>${moeda(totalCot(c, x))}</b>${completa(c, x) ? '' : '<br>Faltam preços de alguns itens.'}</p>${x.obs ? `<p>${esc(x.obs)}</p>` : ''}` + (fm[x.fornecedorId]?.telefone ? `<a class="btn sec" target="_blank" rel="noopener" href="${Cad.zap(fm[x.fornecedorId].telefone)}">Chamar no WhatsApp</a>` : ''),
          [...(c.escolhida === j ? [] : [['escolher', 'Escolher este fornecedor', '']]), ['editar', 'Editar preços', 'sec'], ['excluir', 'Excluir cotação', 'perigo']]);
        if (v === 'escolher') c.escolhida = j;
        else if (v === 'editar') { const o = await formCot(x); if (o) c.cotacoes[j] = o; else return; }
        else if (v === 'excluir') { c.cotacoes.splice(j, 1); if (c.escolhida === j) c.escolhida = null; else if (c.escolhida > j) c.escolhida--; }
        else return;
        await gravar(); return pinta();
      }
      if (a === 'addIt') { const o = await formItem(null); if (o) { c.itens.push(o); c.cotacoes.forEach(x => x.precos.push(null)); await gravar(); pinta(); } }
      else if (a === 'addCat') {
        if (!cat.length) return toast('O catálogo está vazio. Cadastre em Mais → Materiais.');
        const r = await formulario('Material do catálogo', [{ nome: 'id', rotulo: 'Material', tipo: 'select', opcoes: [...cat].sort(porNome).map(x => [x.id, `${x.nome} (${x.unidade})${x.ultimoPreco != null ? ' · ' + moeda(x.ultimoPreco) : ''}`]) }, { nome: 'qtd', rotulo: 'Quantidade', tipo: 'number', padrao: 1, obrig: true }]);
        if (r) { const x = cat.find(m => m.id == r.id); c.itens.push({ materialId: x.id, item: x.nome, unidade: x.unidade, qtd: r.qtd, preco: x.ultimoPreco ?? null }); c.cotacoes.forEach(q => q.precos.push(null)); await gravar(); pinta(); }
      }
      else if (a === 'addQ') { const o = await formCot(null); if (o) { c.cotacoes.push(o); await gravar(); pinta(); } }
      else if (a === 'menor') { const v = c.cotacoes.map((x, j) => [j, totalCot(c, x), completa(c, x)]).filter(x => x[2]).sort((x, y) => x[1] - y[1]); c.escolhida = v[0][0]; await gravar(); pinta(); }
      else if (a === 'comprar') { if (await comprar(c.cotacoes[c.escolhida].fornecedorId, valorCompra(c))) pinta(); }
      else if (a === 'direta') {
        const r = await formulario('Compra direta', [{ nome: 'fornecedorId', rotulo: 'Fornecedor', tipo: 'select', opcoes: [['', '— escolha —'], ...fs.filter(f => f.ativo !== false).sort(porNome).map(f => [f.id, f.nome])] }, { tipo: 'atalho', valor: 'novoF', rotulo: '+ Cadastrar novo fornecedor' }]);
        if (!r) return; let fid = +r.fornecedorId;
        if (r.__atalho) { const n = await novoFornecedor(); if (!n) return; fs = await DB.todos('fornecedores'); fm = mapa(fs); fid = n.id; }
        if (!fid) return toast('Escolha o fornecedor.');
        if (await comprar(fid, valorCompra(c))) pinta();
      }
      else if (a === 'receber') {
        const r = await formulario('Material recebido', [{ nome: 'dataRecebimento', rotulo: 'Data do recebimento', tipo: 'date', padrao: hoje(), obrig: true }]);
        if (r) { c.status = 'recebida'; c.dataRecebimento = r.dataRecebimento; await gravar(); pinta(); }
      }
      else if (a === 'reabrir') {
        if (!await confirmar('Voltar esta compra para cotação? A despesa lançada será excluída.', 'Desfazer compra', true)) return;
        if (c.despesaId) await DB.excluir('despesas', c.despesaId);
        Object.assign(c, { status: 'cotacao', despesaId: null, dataRecebimento: null }); await gravar(); pinta();
      }
      else if (a === 'cancelar') { if (await confirmar('Cancelar esta cotação?', 'Cancelar', true)) { c.status = 'cancelada'; await gravar(); pinta(); } }
      else if (a === 'excluir') { if (await confirmar('Excluir esta compra?', 'Excluir', true)) { await DB.excluir('compras', c.id); location.hash = '#/compras'; } }
    };
    pinta();
  }

  App.provedoresLembrete.push(async () => {
    const fm = mapa(await DB.todos('fornecedores'));
    return (await DB.todos('compras')).filter(c => c.status === 'comprada' && c.dataPagamento && App.diasDesde(c.dataPagamento) >= 3)
      .map(c => ({ texto: `Material da compra ${rotulo(c)} (${fm[c.fornecedorId]?.nome || ''}) ainda não foi marcado como recebido.`, href: '#/compra?id=' + c.id, acao: 'Abrir' }));
  });
  App.rota('fornecedores', { titulo: 'Fornecedores', render: fornecedores });
  App.rota('compras', { titulo: 'Compras de materiais', render: lista });
  App.rota('compra', { titulo: 'Compra', nav: 'mais', voltar: 'compras', render: editor });
  return { ST, rotulo, valorCompra, novoFornecedor };
})();
