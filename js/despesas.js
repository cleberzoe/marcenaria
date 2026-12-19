// Despesas da oficina e custo real dos serviços.
// Despesa sem serviço = despesa geral da oficina. Despesa com serviço = custo direto daquele serviço.
const Desp = (() => {
  const { esc, moeda, data, toast, confirmar, formulario, hoje } = App;
  const CATS = [['material', 'Material'], ['aluguel', 'Aluguel'], ['energia', 'Energia/água'], ['transporte', 'Combustível/transporte'],
    ['ferramentas', 'Ferramentas e manutenção'], ['impostos', 'Impostos e taxas'], ['outros', 'Outros']], CN = Object.fromEntries(CATS);
  const FORMAS = [['pix', 'Pix'], ['dinheiro', 'Dinheiro'], ['cartao', 'Cartão'], ['boleto', 'Boleto'], ['transferencia', 'Outros (transferência etc.)']], FN = Object.fromEntries(FORMAS);
  const soma = a => a.reduce((x, y) => x + y, 0), arred = v => Math.round(v * 100) / 100;
  const mapa = l => Object.fromEntries(l.map(x => [x.id, x]));
  const L = (r, v, b) => `<div class="linha"><span>${r}</span>${b ? `<b>${v}</b>` : `<span>${v}</span>`}</div>`;
  const pct = (a, b) => b ? (a / b * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '-';
  const ultimoDia = (ano, m) => new Date(ano, m, 0).getDate();
  const mesDe = (mes, delta) => { const [a, m] = mes.split('-').map(Number), d = new Date(a, m - 1 + delta, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

  // Custo real de um serviço. Repasses = o combinado nas atividades (terceirizados e auxiliares), pago ou não.
  function custo(s, ats, ds, ex) {
    const repasses = soma(ats.filter(a => ex[a.executorId] && ex[a.executorId].tipo !== 'dono').map(a => +a.repasse || 0));
    const despesas = soma(ds.map(d => +d.valor || 0)), valor = +s.valorTotal || 0, lucro = arred(valor - repasses - despesas);
    const matOrcado = s.fornecedor === 'marceneiro' ? soma((s.materiais || []).map(m => (+m.qtd || 0) * (+m.preco || 0))) : 0;
    const matGasto = soma(ds.filter(d => d.categoria === 'material').map(d => +d.valor || 0));
    return { valor, repasses, despesas, custos: repasses + despesas, lucro, margem: pct(lucro, valor), matOrcado, matGasto };
  }

  // Formulário de despesa. base pode trazer servicoId já definido.
  async function form(base, titulo) {
    const [ss, cs] = await Promise.all([DB.todos('servicos'), DB.todos('clientes')]), cn = mapa(cs);
    const opSrv = ss.filter(s => s.status !== 'cancelado' || s.id === base?.servicoId).sort((a, b) => b.id - a.id)
      .map(s => [String(s.id), `${Srv.rotulo(s)} · ${cn[s.clienteId]?.nome || ''}${s.descricao ? ' · ' + s.descricao : ''}`]);
    const v = { ...(base || {}), servicoId: base?.servicoId ? String(base.servicoId) : '' };
    const r = await formulario(titulo || (base?.id ? 'Editar despesa' : 'Nova despesa'), [
      { nome: 'descricao', rotulo: 'Descrição', obrig: true },
      { nome: 'valor', rotulo: 'Valor (R$)', tipo: 'number', obrig: true },
      { nome: 'data', rotulo: 'Data', tipo: 'date', padrao: hoje(), obrig: true },
      { nome: 'categoria', rotulo: 'Categoria', tipo: 'select', opcoes: CATS, padrao: 'outros' },
      { nome: 'servicoId', rotulo: 'Serviço', tipo: 'select', opcoes: [['', 'Nenhum (despesa geral da oficina)'], ...opSrv] },
      { nome: 'forma', rotulo: 'Forma de pagamento', tipo: 'select', opcoes: FORMAS, padrao: 'pix' },
      { nome: 'fixa', rotulo: 'Despesa fixa mensal (aluguel, luz…)', tipo: 'checkbox' },
      { nome: 'obs', rotulo: 'Observação' }], v);
    if (!r) return null;
    if (!(r.valor > 0)) { toast('Informe um valor maior que zero.'); return null; }
    const o = { ...(base || {}), ...r, valor: arred(r.valor), servicoId: r.servicoId ? +r.servicoId : null };
    o.id = await DB.salvar('despesas', o); toast('Despesa salva.');
    return o;
  }

  // Ficha de uma despesa: editar ou excluir. Devolve true se algo mudou.
  async function abrir(d) {
    const s = d.servicoId ? await DB.obter('servicos', d.servicoId) : null;
    const v = await Cad.ficha(d.descricao, `<p><b>${moeda(d.valor)}</b> · ${data(d.data)}<br>${esc(CN[d.categoria] || '')} · ${esc(FN[d.forma] || '')}<br>${s ? 'Serviço ' + esc(Srv.rotulo(s)) : 'Despesa geral da oficina'}${d.fixa ? ' · fixa mensal' : ''}${d.obs ? '<br>' + esc(d.obs) : ''}</p>`,
      [['editar', 'Editar', ''], ['excluir', 'Excluir', 'perigo']]);
    if (v === 'editar') return !!await form(d);
    if (v === 'excluir' && await confirmar('Excluir esta despesa?', 'Excluir', true)) { await DB.excluir('despesas', d.id); return true; }
    return false;
  }

  const linha = (d, sm) => `<div class="linha" data-desp="${d.id}" role="button" tabindex="0" style="cursor:pointer"><span>${esc(d.descricao)}<small>${data(d.data)} · ${esc(CN[d.categoria] || '')}${sm ? ' · ' + (d.servicoId && sm[d.servicoId] ? 'Serviço ' + esc(Srv.rotulo(sm[d.servicoId])) : 'Geral da oficina') : ''}${d.fixa ? ' · fixa' : ''}</small></span><b>${moeda(d.valor)}</b></div>`;
  const porCategoria = ds => { const t = {}; ds.forEach(d => t[d.categoria] = (t[d.categoria] || 0) + (+d.valor || 0)); return CATS.filter(([k]) => t[k]).map(([k, n]) => [n, t[k]]); };

  // ---------- tela de despesas (por mês)
  let mes = hoje().slice(0, 7);
  async function tela(el) {
    const [todas, ss] = await Promise.all([DB.todos('despesas'), DB.todos('servicos')]), sm = mapa(ss);
    const ds = todas.filter(d => (d.data || '').slice(0, 7) === mes).sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id);
    const ger = ds.filter(d => !d.servicoId), srv = ds.filter(d => d.servicoId), tot = l => soma(l.map(d => +d.valor || 0));
    const rotMes = new Date(mes + '-01T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    el.innerHTML = `<button class="btn" data-a="nova">+ Nova despesa</button>
<div class="acoes"><button class="btn sec" data-m="-1">‹ Anterior</button><button class="btn sec" data-m="1">Próximo ›</button></div><input type="month" id="mes" value="${mes}" aria-label="Mês" style="margin-top:10px">
<div class="card" style="margin-top:12px"><h2 style="text-transform:capitalize">${rotMes}</h2>${L('Despesas gerais da oficina', moeda(tot(ger)))}${L('Despesas dos serviços', moeda(tot(srv)))}${L('Total do mês', moeda(tot(ds)), 1)}
  ${porCategoria(ds).map(([n, v]) => L(`<small>${esc(n)}</small>`, moeda(v))).join('')}</div>
<div class="card"><h2>Lançamentos</h2>${ds.map(d => linha(d, sm)).join('') || '<p class="dica">Nenhuma despesa neste mês.</p>'}</div>
<button class="btn sec" data-a="fixas">Copiar despesas fixas do mês anterior</button>
<p class="dica">Despesas ligadas a um serviço entram no custo real daquele serviço. As demais são despesas gerais da oficina.</p>`;
    const troca = v => { mes = v; tela(el); };
    el.querySelector('#mes').onchange = e => e.target.value && troca(e.target.value);
    el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => troca(mesDe(mes, +b.dataset.m)));
    el.onclick = async e => {
      const b = e.target.closest('[data-a]'), r = e.target.closest('[data-desp]');
      if (r) { if (await abrir(ds.find(d => d.id == r.dataset.desp))) tela(el); }
      else if (b?.dataset.a === 'nova') {
        const h = hoje(), [a, m] = mes.split('-').map(Number);
        if (await form({ data: h.slice(0, 7) === mes ? h : `${mes}-${String(Math.min(+h.slice(8), ultimoDia(a, m))).padStart(2, '0')}` })) tela(el);
      }
      else if (b?.dataset.a === 'fixas') {
        const ant = mesDe(mes, -1), [a, m] = mes.split('-').map(Number), chave = d => `${d.descricao}|${d.categoria}`.toLowerCase();
        const ja = new Set(ds.filter(d => d.fixa).map(chave)), novas = todas.filter(d => d.fixa && (d.data || '').slice(0, 7) === ant && !ja.has(chave(d)));
        if (!novas.length) return toast('Nenhuma despesa fixa nova para copiar.');
        if (!await confirmar(`Copiar ${novas.length} despesa(s) fixa(s) de ${data(ant + '-01').slice(3)} para este mês, com o mesmo valor?`, 'Copiar')) return;
        for (const d of novas) { const { id, ...x } = d; await DB.salvar('despesas', { ...x, data: `${mes}-${String(Math.min(+d.data.slice(8), ultimoDia(a, m))).padStart(2, '0')}` }); }
        toast(novas.length + ' despesa(s) copiada(s).'); tela(el);
      }
    };
  }

  // ---------- quadro "Custo real e lucro" do financeiro do serviço
  async function quadroServico(s, ats, ex) {
    const ds = (await DB.porIndice('despesas', 'servicoId', s.id)).sort((a, b) => a.data.localeCompare(b.data)), c = custo(s, ats, ds, ex);
    const html = `<div class="card"><h2>Custo real e lucro</h2>${L('Valor do serviço', moeda(c.valor))}${L('(−) Repasses a terceirizados e auxiliares', moeda(c.repasses))}${L('(−) Despesas do serviço', moeda(c.despesas))}
  ${L('Lucro real', moeda(c.lucro), 1)}${L('Margem', c.margem)}
  ${c.matOrcado || c.matGasto ? L('Material orçado × gasto', `${moeda(c.matOrcado)} × ${moeda(c.matGasto)}`) + (c.matOrcado && c.matGasto > c.matOrcado + 0.005 ? `<p class="dica">O material gasto passou ${moeda(c.matGasto - c.matOrcado)} do orçado.</p>` : '') : ''}
  <h3 style="margin:10px 0 0">Despesas lançadas</h3>${ds.map(d => linha(d)).join('') || '<p class="dica">Nenhuma despesa lançada neste serviço.</p>'}
  <button class="btn" data-d="nova">+ Lançar despesa do serviço</button>${c.matOrcado && !c.matGasto ? '<button class="btn sec" data-d="mat">Lançar materiais do orçamento como despesa</button>' : ''}</div>`;
    const clique = async e => {
      const b = e.target.closest('[data-d]'), r = e.target.closest('[data-desp]');
      if (r) return abrir(ds.find(d => d.id == r.dataset.desp));
      if (b?.dataset.d === 'nova') return !!await form({ servicoId: s.id, data: hoje() });
      if (b?.dataset.d === 'mat') return !!await form({ servicoId: s.id, data: hoje(), categoria: 'material', descricao: 'Materiais do serviço ' + Srv.rotulo(s), valor: arred(c.matOrcado),
        obs: (s.materiais || []).map(m => `${m.item} (${m.qtd} ${m.unidade})`).join(', ') });
      return null; // não era deste quadro
    };
    return { html, clique, c };
  }

  App.rota('despesas', { titulo: 'Despesas', render: tela });
  return { CATS, CN, FN, custo, form, abrir, quadroServico, porCategoria, linha };
})();
