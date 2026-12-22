// Etapa 5a: serviços, atividades, garantia e ordens de serviço (interna e do terceirizado).
const Srv = (() => {
  const { esc, moeda, data, toast, confirmar, formulario, hoje } = App;
  const ST = { andamento: 'Em andamento', concluido: 'Concluído', cancelado: 'Cancelado' };
  const STA = { pendente: 'Pendente', andamento: 'Em andamento', concluida: 'Concluída' };
  const param = k => new URLSearchParams(location.hash.split('?')[1] || '').get(k);
  const porNome = (a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR');
  const rotulo = s => s.numero || 'S' + s.id;
  const soma = a => a.reduce((x, y) => x + y, 0);
  // Repasse de uma atividade dentro do serviço: usa a mesma regra do orçamento (Orc.calcular),
  // inclusive a parte proporcional dos materiais quando a configuração manda incidir sobre serviço + materiais.
  const repasseCalc = (s, ats, a, exMap) => {
    const i = ats.findIndex(x => a.id != null && x.id === a.id), lista = i < 0 ? [...ats, a] : ats.map((x, j) => j === i ? a : x);
    return Orc.calcular({ fornecedor: s.fornecedor }, lista, s.materiais || [], exMap).rep[i < 0 ? lista.length - 1 : i];
  };

  // Chamado pelo orçamento ao ser aprovado: copia atividades e materiais para um serviço.
  async function criarDeOrcamento(st) {
    const o = st.o, exs = Object.fromEntries((await DB.todos('executores')).map(e => [e.id, e])), c = Orc.calcular(o, st.ats, st.mats, exs);
    const sid = await DB.salvar('servicos', { orcamentoId: o.id, numero: o.numero, clienteId: o.clienteId, descricao: o.descricao, obs: o.obs, status: 'andamento', dataInicio: hoje(),
      dataConclusao: null, garantiaDias: o.garantiaDias, garantiaAte: null, valorTotal: c.total, pagForma: o.pagForma, pagParcelas: o.pagParcelas, pagTotalCartao: o.pagTotalCartao, fornecedor: o.fornecedor,
      materiais: st.mats.map(m => ({ item: m.item, qtd: m.qtd, unidade: m.unidade, preco: m.preco })) });
    for (const [i, a] of st.ats.entries())
      await DB.salvar('atividades', { servicoId: sid, descricao: a.descricao, tipoServicoId: a.tipoServicoId, executorId: a.executorId, valor: a.valor, repasseTipo: a.repasseTipo, repasseValor: a.repasseValor,
        repasse: c.rep[i], prazo: null, status: 'pendente', statusTerceiro: a.statusTerceiro || 'na', fotos: a.fotos || [] });
    for (const r of await DB.porIndice('recebimentos', 'orcamentoId', o.id)) { r.servicoId = sid; await DB.salvar('recebimentos', r); } // pagamentos do pedido passam para o serviço
    o.servicoId = sid; if (o.status !== 'execucao' && o.status !== 'concluido') o.status = 'aprovado'; await DB.salvar('orcamentos', o);
    return sid;
  }

  // mantém a situação do pedido de origem em dia com o serviço (iniciar atividade → Em execução; concluir → Concluído; reabrir → Em execução)
  // "so" limita a troca a pedidos que estão nessa situação (ex.: só passa para Em execução quem está Aprovado)
  const sitPedido = async (s, st, so) => { if (!s.orcamentoId) return; const o = await DB.obter('orcamentos', s.orcamentoId); if (o && o.status !== st && (!so || o.status === so)) { o.status = st; await DB.salvar('orcamentos', o); } };

  // prioridade do serviço: a do pedido de origem; o serviço avulso tem a sua
  const prioSrv = (s, om) => Orc.prioDe(s.orcamentoId && om[s.orcamentoId] ? om[s.orcamentoId] : s);
  const campoPrio = { nome: 'prioridade', rotulo: 'Prioridade', tipo: 'select', opcoes: Object.entries(Orc.PRIO), padrao: 'normal' };

  // ---------- lista
  let filtro = 'andamento';
  async function lista(el) {
    const [ss, cs, ats, os, vs] = await Promise.all(['servicos', 'clientes', 'atividades', 'orcamentos', 'visitas'].map(s => DB.todos(s))), nome = Object.fromEntries(cs.map(c => [c.id, c.nome]));
    const om = Object.fromEntries(os.map(o => [o.id, o]));
    const l = Orc.ordenar(ss.filter(s => !filtro || s.status === filtro).map(s => ({ s, prio: prioSrv(s, om), visita: Orc.proxVisita(vs, s.orcamentoId, s.id), valor: s.valorTotal })), 'servicos', (a, b) => b.s.id - a.s.id);
    el.innerHTML = `<button class="btn" data-n>Novo serviço avulso</button>
      <div class="filtros"><select id="fil" aria-label="Situação"><option value="">Todos</option>${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${filtro === k ? 'selected' : ''}>${v}</option>`).join('')}</select>${Orc.seletorOrdem('servicos')}</div>
      <div class="card" style="margin-top:12px">${l.map(({ s, prio, visita }) => { const a = ats.filter(x => x.servicoId === s.id);
        return `<a class="linha" href="#/servico?id=${s.id}"><span><span class="nm">${esc(nome[s.clienteId] || '?')}</span><small>${esc(s.descricao || '')} · ${ST[s.status]} · ${a.filter(x => x.status === 'concluida').length}/${a.length} atividades${Orc.txtVisita(visita)}</small>${Orc.etqPrio({ prioridade: prio })}</span><span><b>${moeda(s.valorTotal)}</b><span class="num">${esc(rotulo(s))}</span></span></a>`; }).join('')
        || `<div class="vazio">${ss.length ? 'Nenhum serviço nesta situação.' : 'Nenhum serviço ainda. Aprove um pedido ou toque em “Novo serviço avulso”.'}</div>`}</div>`;
    el.querySelector('#fil').onchange = e => { filtro = e.target.value; lista(el); };
    el.querySelector('[data-n]').onclick = async () => {
      if (!cs.length) return toast('Cadastre um cliente primeiro.');
      const r = await formulario('Novo serviço avulso', [{ nome: 'clienteId', rotulo: 'Cliente', tipo: 'select', opcoes: cs.sort(porNome).map(c => [c.id, c.nome]) }, { nome: 'descricao', rotulo: 'Descrição', obrig: true },
        { nome: 'valorTotal', rotulo: 'Valor total cobrado (R$)', tipo: 'number', obrig: true }, campoPrio, { nome: 'dataInicio', rotulo: 'Início', tipo: 'date', padrao: hoje() }, { nome: 'garantiaDias', rotulo: 'Garantia (dias)', tipo: 'number', padrao: App.cfg.garantiaDias }]);
      if (r) location.hash = '#/servico?id=' + await DB.salvar('servicos', { ...r, clienteId: +r.clienteId, status: 'andamento', materiais: [], fornecedor: 'na', dataConclusao: null, garantiaAte: null });
    };
  }

  // ---------- detalhe
  async function detalhe(el) {
    const id = +param('id'), s = await DB.obter('servicos', id); if (!s) return el.innerHTML = '<div class="alerta">Serviço não encontrado.</div>';
    const [cl, ats, exl, tipos] = await Promise.all([DB.obter('clientes', s.clienteId), DB.porIndice('atividades', 'servicoId', id), DB.todos('executores'), DB.todos('tiposServico')]);
    ats.sort((a, b) => a.id - b.id);
    const ex = Object.fromEntries(exl.map(e => [e.id, e])), tn = Object.fromEntries(tipos.map(t => [t.id, t.nome])), c = cl || {};
    const terceiros = [...new Set(ats.filter(a => ex[a.executorId]?.tipo === 'terceiro').map(a => a.executorId))];
    const dif = Math.abs(soma(ats.map(a => +a.valor || 0)) - (s.valorTotal || 0)) > 0.005;
    const L = (r, v) => v ? `<div class="linha"><span>${r}</span><b>${v}</b></div>` : '';
    const lT = a => ex[a.executorId]?.tipo === 'terceiro';
    const linA = a => `<div class="linha" data-at="${a.id}" role="button" tabindex="0" style="cursor:pointer"><span>${lT(a) ? '<span class="tag">Terceirizado</span>' : ''}${esc(a.descricao)}<small>${esc(tn[a.tipoServicoId] || '')} · ${lT(a) ? 'Terceirizado: ' : ''}${esc(ex[a.executorId]?.nome || '?')} · ${moeda(a.valor)}${lT(a) ? ` · repasse ${moeda(a.repasse)} · ${Orc.STT[a.statusTerceiro]}` : (a.repasse ? ` · combinado ${moeda(a.repasse)}` : '')}${a.prazo ? ' · prazo ' + data(a.prazo) : ''}</small>${Cad.miniFotos(a.fotos)}</span><b>${STA[a.status]}</b></div>`;
    const prop = ats.filter(a => !lT(a)), terc = ats.filter(lT);
    const blocoAt = (prop.length ? '<h3 style="margin:6px 0">Execução própria e auxiliares</h3>' + prop.map(linA).join('') : '') +
      (terc.length ? `<div class="bloco-terc"><h3 style="margin:6px 0">Executados por terceirizados</h3>${terc.map(linA).join('')}<div class="linha"><span>Total de repasse aos terceirizados</span><b>${moeda(soma(terc.map(a => +a.repasse || 0)))}</b></div></div>` : '') || '<p class="dica">Nenhuma atividade.</p>';
    el.innerHTML = `<div class="card"><h2>${esc(rotulo(s))} · ${esc(s.descricao || '')}</h2>
  ${L('Cliente', esc(c.nome || ''))}${L('Situação', ST[s.status])}${L('Início', data(s.dataInicio))}${L('Conclusão', data(s.dataConclusao))}${L('Garantia até', data(s.garantiaAte))}${L('Valor total', moeda(s.valorTotal))}
  ${dif ? `<p class="dica">As atividades somam ${moeda(soma(ats.map(a => +a.valor || 0)))}, diferente do valor total.</p>` : ''}</div>
<div class="card"><h2>Atividades</h2>${blocoAt}${ats.length ? '<p class="dica">Toque numa atividade para ver ou adicionar fotos do local.</p>' : ''}
  <button class="btn sec" data-a="addAt">+ Adicionar atividade</button><a class="btn mini sec" style="margin-top:10px" href="#/terceirizados">Cadastro de terceirizados</a></div>
${(s.materiais || []).length ? `<div class="card"><h2>Materiais</h2>${s.materiais.map(m => `<div class="linha"><span>${esc(m.item)}</span><span>${m.qtd} ${esc(m.unidade)}</span></div>`).join('')}<p class="dica">Fornecidos por: ${esc(Orc.FORN[s.fornecedor] || '')}</p></div>` : ''}
<div class="card"><h2>Documentos e agenda</h2><a class="btn" href="#/fin-servico?id=${id}">Financeiro do serviço</a><a class="btn sec" href="#/os-interna?id=${id}">Ordem de serviço interna</a>
  ${terceiros.map(t => `<a class="btn sec" href="#/os-terceiro?s=${id}&e=${t}">OS do terceirizado: ${esc(ex[t].nome)}</a>`).join('')}
  <button class="btn sec" data-a="visita">Agendar visita</button><a class="btn sec" href="#/compra?servico=${id}">Comprar materiais (cotar com fornecedores)</a></div>
${s.status === 'andamento' ? '<button class="btn" data-a="concluir">Concluir serviço</button><button class="btn sec" data-a="cancelar">Cancelar serviço</button>' : '<button class="btn sec" data-a="reabrir">Reabrir serviço</button>'}
<button class="btn sec" data-a="editar">Editar dados</button><button class="btn perigo" data-a="excluir">Excluir serviço</button>`;

    const form = async a => {
      const o = await Orc.formAtividade(a, true); if (!o) return;
      o.servicoId = id; const e = await DB.obter('executores', o.executorId);
      if (!a || ['valor', 'repasseTipo', 'repasseValor', 'executorId'].some(k => o[k] !== a[k])) o.repasse = repasseCalc(s, ats, o, { ...ex, ...(e ? { [e.id]: e } : {}) });
      await DB.salvar('atividades', o);
      if (!a || o.valor !== a.valor) await recalcRepasses();
    };
    // Com a base "serviço + material", a parte do material de cada atividade depende do valor das outras:
    // ao incluir, excluir ou mudar o valor de uma atividade, o repasse de todas é refeito.
    const recalcRepasses = async () => {
      if (App.cfg.basePerc !== 'servicoMaterial' || s.fornecedor !== 'marceneiro' || !(s.materiais || []).length) return;
      const l = (await DB.porIndice('atividades', 'servicoId', id)).sort((x, y) => x.id - y.id), exs = Object.fromEntries((await DB.todos('executores')).map(x => [x.id, x]));
      const rep = Orc.calcular({ fornecedor: s.fornecedor }, l, s.materiais, exs).rep;
      for (const [i, x] of l.entries()) if (Math.abs((+x.repasse || 0) - rep[i]) > 0.004) { x.repasse = rep[i]; await DB.salvar('atividades', x); }
    };
    el.onclick = async e => {
      const row = e.target.closest('[data-at]'), b = e.target.closest('[data-a]');
      if (row) {
        const a = ats.find(x => x.id == row.dataset.at);
        const v = await Cad.fichaComFotos(a.descricao, `<p>${esc(ex[a.executorId]?.nome || '')} · ${moeda(a.valor)}</p>`, a, [
          ...(a.status === 'pendente' ? [['andamento', 'Iniciar atividade', '']] : []), ...(a.status !== 'concluida' ? [['concluida', 'Marcar como concluída', a.status === 'pendente' ? 'sec' : '']] : [['pendente', 'Reabrir atividade', '']]),
          ['editar', 'Editar', 'sec'], ['excluir', 'Excluir', 'perigo']], x => DB.salvar('atividades', x), 'Fotos do local onde será executado');
        if (v === 'fotos') return App.ir();
        if (['pendente', 'andamento', 'concluida'].includes(v)) { a.status = v; await DB.salvar('atividades', a); if (v !== 'pendente' && s.status === 'andamento') await sitPedido(s, 'execucao', 'aprovado'); }
        else if (v === 'editar') await form(a);
        else if (v === 'excluir' && await confirmar('Excluir esta atividade?', 'Excluir', true)) { await DB.excluir('atividades', a.id); await recalcRepasses(); }
        else return;
        return App.ir();
      }
      if (!b) return; const a = b.dataset.a;
      if (a === 'addAt') { await form(null); App.ir(); }
      else if (a === 'visita') { if (await Agenda.nova({ clienteId: s.clienteId, servicoId: id })) toast('Visita agendada.'); }
      else if (a === 'concluir') {
        const r = await formulario('Concluir serviço', [{ nome: 'dataConclusao', rotulo: 'Data de conclusão', tipo: 'date', padrao: hoje(), obrig: true }, { nome: 'garantiaDias', rotulo: 'Garantia (dias)', tipo: 'number', padrao: s.garantiaDias ?? App.cfg.garantiaDias ?? 0 }]);
        if (!r) return; Object.assign(s, r, { status: 'concluido', garantiaAte: r.garantiaDias ? Orc.addDias(r.dataConclusao, r.garantiaDias) : null });
        for (const x of ats) if (x.status !== 'concluida') { x.status = 'concluida'; await DB.salvar('atividades', x); }
        await DB.salvar('servicos', s); await sitPedido(s, 'concluido'); toast(s.orcamentoId ? 'Serviço concluído. O pedido passou para “Concluído”.' : 'Serviço concluído.'); App.ir();
      }
      else if (a === 'cancelar' && await confirmar('Cancelar este serviço?', 'Cancelar serviço', true)) { s.status = 'cancelado'; s.dataCancelamento = hoje(); await DB.salvar('servicos', s); App.ir(); }
      else if (a === 'reabrir') { Object.assign(s, { status: 'andamento', dataConclusao: null, garantiaAte: null, dataCancelamento: null }); await DB.salvar('servicos', s); await sitPedido(s, 'execucao'); App.ir(); }
      else if (a === 'editar') {
        const r = await formulario('Editar serviço', [{ nome: 'descricao', rotulo: 'Descrição', obrig: true }, { nome: 'valorTotal', rotulo: 'Valor total (R$)', tipo: 'number', obrig: true }, ...(s.orcamentoId ? [] : [campoPrio]), { nome: 'dataInicio', rotulo: 'Início', tipo: 'date' }, { nome: 'garantiaDias', rotulo: 'Garantia (dias)', tipo: 'number' }], s);
        if (r) { Object.assign(s, r); if (s.dataConclusao && s.garantiaDias) s.garantiaAte = Orc.addDias(s.dataConclusao, s.garantiaDias); await DB.salvar('servicos', s); App.ir(); }
      }
      else if (a === 'excluir') {
        const usado = (await Promise.all(['recebimentos', 'pagamentos', 'despesas'].map(t => DB.porIndice(t, 'servicoId', id)))).some(l => l.length);
        if (usado) return toast('Há recebimentos, pagamentos ou despesas neste serviço. Não dá para excluir.');
        if (!await confirmar('Excluir este serviço e suas atividades?', 'Excluir', true)) return;
        for (const x of ats) await DB.excluir('atividades', x.id);
        for (const v of await DB.todos('visitas')) if (v.servicoId === id) { v.servicoId = null; await DB.salvar('visitas', v); }
        for (const c of await DB.porIndice('compras', 'servicoId', id)) { c.servicoId = null; await DB.salvar('compras', c); } // compras do serviço viram compras gerais da oficina
        if (s.orcamentoId) { const o = await DB.obter('orcamentos', s.orcamentoId); if (o) { o.servicoId = null; await DB.salvar('orcamentos', o); } }
        await DB.excluir('servicos', id); location.hash = '#/servicos';
      }
    };
  }

  // ---------- documentos
  const cab = e => `<div style="display:flex;gap:12px;align-items:center">${e.empresaLogo ? `<img src="${e.empresaLogo}" alt="" style="max-height:64px;max-width:120px">` : ''}<div><b style="font-size:1.15rem">${esc(e.empresaNome || '')}</b><br>${esc(e.empresaTel || '')}</div></div>`;
  const tab = (cab, linhas) => `<table><tr>${cab.map((h, i) => `<th class="${i > 1 ? 'd' : ''}">${h}</th>`).join('')}</tr>${linhas.map(l => `<tr>${l.map((x, i) => `<td class="${i > 1 ? 'd' : ''}">${x}</td>`).join('')}</tr>`).join('')}</table>`;
  const assin = (a, b) => `<div style="display:flex;gap:24px;margin-top:40px"><div style="flex:1;border-top:1px solid #111;text-align:center;padding-top:4px">${a}</div><div style="flex:1;border-top:1px solid #111;text-align:center;padding-top:4px">${b}</div></div>`;
  async function base() {
    const id = +(param('id') || param('s')), s = await DB.obter('servicos', id); if (!s) return null;
    const [cl, ats, exl, tipos] = await Promise.all([DB.obter('clientes', s.clienteId), DB.porIndice('atividades', 'servicoId', id), DB.todos('executores'), DB.todos('tiposServico')]);
    return { s, c: cl || {}, ats: ats.sort((a, b) => a.id - b.id), ex: Object.fromEntries(exl.map(e => [e.id, e])), tn: Object.fromEntries(tipos.map(t => [t.id, t.nome])) };
  }
  const barra = (id, extra = '') => `<div class="no-print"><a class="btn sec" href="#/servico?id=${id}">← Voltar ao serviço</a></div>`;
  const rodape = (extra = '') => `<div class="no-print">${extra}<button class="btn sec" data-p>Imprimir / salvar como PDF</button></div>`;

  async function osInterna(el) {
    const d = await base(); if (!d) return el.innerHTML = '<div class="alerta">Serviço não encontrado.</div>';
    const { s, c, ats, ex, tn } = d, e = App.cfg, mats = s.materiais || [];
    el.innerHTML = `${barra(s.id)}<article class="doc" style="margin-top:12px">${cab(e)}
  <h2 style="margin-top:16px">Ordem de serviço interna nº ${esc(rotulo(s))}</h2>
  <p><b>Cliente:</b> ${esc(c.nome || '')}${c.telefone ? ' · ' + esc(c.telefone) : ''}${c.endereco ? '<br>' + esc(c.endereco).replace(/\n/g, '<br>') : ''}</p>
  <p><b>Serviço:</b> ${esc(s.descricao || '')}<br>Início: ${data(s.dataInicio)} · Situação: ${ST[s.status]}</p>
  <h3>Atividades</h3>${tab(['Atividade', 'Executor', 'Prazo', 'Valor', 'Repasse'], ats.map(a => [esc(a.descricao) + `<br><small>${esc(tn[a.tipoServicoId] || '')}</small>`, (ex[a.executorId]?.tipo === 'terceiro' ? '<b>TERCEIRIZADO:</b> ' : '') + esc(ex[a.executorId]?.nome || ''), data(a.prazo) || '-', moeda(a.valor), a.repasse ? moeda(a.repasse) + (ex[a.executorId]?.tipo === 'auxiliar' ? ' (aux.)' : '') : '-']))}
  ${ats.some(a => a.fotos?.length) ? `<h3>Fotos do local</h3>${ats.filter(a => a.fotos?.length).map(a => `<div class="doc-foto"><b>${esc(a.descricao)}</b>${App.galeria(a.fotos)}</div>`).join('')}` : ''}
  ${mats.length ? `<h3>Materiais (fornecidos por: ${esc(Orc.FORN[s.fornecedor] || '')})</h3>${tab(['Item', 'Qtd', 'Unit.', 'Total'], mats.map(m => [esc(m.item), `${m.qtd} ${esc(m.unidade)}`, moeda(m.preco), moeda(m.qtd * m.preco)]))}` : ''}
  <p class="d" style="font-size:1.15rem"><b>Valor total: ${moeda(s.valorTotal)}</b></p>${s.obs ? `<p><b>Obs.:</b> ${esc(s.obs)}</p>` : ''}
  ${assin('Responsável', 'Cliente')}</article>${rodape()}`;
    el.querySelector('[data-p]').onclick = () => print();
  }

  // OS do terceirizado: nunca mostra o valor cobrado do cliente, só o valor dele.
  async function osTerceiro(el) {
    const d = await base(), eid = +param('e'); if (!d) return el.innerHTML = '<div class="alerta">Serviço não encontrado.</div>';
    const { s, c, ex, tn } = d, ats = d.ats.filter(a => a.executorId === eid), t = ex[eid] || {}, e = App.cfg, mats = s.materiais || [];
    const total = soma(ats.map(a => +a.repasse || 0)), forn = Orc.FORN[s.fornecedor] || '';
    const txt = [`*Ordem de serviço ${rotulo(s)}*${e.empresaNome ? ' - ' + e.empresaNome : ''}`, `Para: ${t.nome}`, `Cliente: ${c.nome || ''}`, c.endereco ? 'Endereço: ' + c.endereco : '', c.maps ? 'Localização: ' + Cad.mapaCliente(c) : '', e.mostrarTelOS && c.telefone ? 'Telefone do cliente: ' + c.telefone : '',
      s.descricao || '', '', '*Atividades*', ...ats.map(a => `• ${a.descricao}${a.prazo ? ' (prazo ' + data(a.prazo) + ')' : ''}: ${moeda(a.repasse)}`), `*Total a receber: ${moeda(total)}*`].filter(x => x !== '' || true).join('\n');
    el.innerHTML = `${barra(s.id)}<article class="doc" style="margin-top:12px">${cab(e)}
  <h2 style="margin-top:16px">Ordem de serviço nº ${esc(rotulo(s))} — terceirizado</h2>
  <p><b>Executor:</b> ${esc(t.nome || '')}${t.telefone ? ' · ' + esc(t.telefone) : ''}</p>
  <p><b>Cliente:</b> ${esc(c.nome || '')}${e.mostrarTelOS && c.telefone ? ' · ' + esc(c.telefone) : ''}${c.endereco ? '<br>' + esc(c.endereco).replace(/\n/g, '<br>') : ''}</p>
  <p><b>Serviço:</b> ${esc(s.descricao || '')}</p>
  <h3>Atividades</h3>${tab(['Atividade', 'Prazo', 'Valor a receber'], ats.map(a => [esc(a.descricao), data(a.prazo) || '-', moeda(a.repasse)]))}
  <p class="d" style="font-size:1.15rem"><b>Total a receber: ${moeda(total)}</b></p>
  ${ats.some(a => a.fotos?.length) ? `<h3>Fotos do local</h3>${ats.filter(a => a.fotos?.length).map(a => `<div class="doc-foto"><b>${esc(a.descricao)}</b>${App.galeria(a.fotos)}</div>`).join('')}` : ''}
  ${mats.length ? `<h3>Materiais (fornecidos por: ${esc(forn)})</h3><p>${mats.map(m => `${esc(m.item)} — ${m.qtd} ${esc(m.unidade)}`).join('<br>')}</p>` : ''}
  ${assin('Marcenaria', esc(t.nome || 'Terceirizado'))}</article>
${rodape(`<a class="btn" data-w target="_blank" rel="noopener" href="${esc((t.telefone ? Cad.zap(t.telefone) : 'https://wa.me/') + '?text=' + encodeURIComponent(txt))}">Enviar pelo WhatsApp</a>`)}`;
    const enviado = async () => { let n = 0; for (const a of ats) if (a.statusTerceiro === 'pendente') { a.statusTerceiro = 'enviado'; await DB.salvar('atividades', a); n++; } if (n) toast('Marcado como “Enviado ao terceirizado”.'); };
    el.querySelector('[data-w]').onclick = enviado; el.querySelector('[data-p]').onclick = () => { print(); enviado(); };
  }

  // ---------- lembretes: garantias que vencem e atividades com prazo
  App.provedoresLembrete.push(async () => {
    const out = [], h = hoje(), nome = Object.fromEntries((await DB.todos('clientes')).map(c => [c.id, c.nome])), ss = await DB.todos('servicos'), mapa = Object.fromEntries(ss.map(s => [s.id, s]));
    for (const s of ss) if (s.status === 'concluido' && s.garantiaAte && s.garantiaAte >= h && s.garantiaAte <= Orc.addDias(h, 15))
      out.push({ texto: `A garantia do serviço ${rotulo(s)} (${nome[s.clienteId] || ''}) termina em ${data(s.garantiaAte)}.`, href: '#/servico?id=' + s.id, acao: 'Abrir' });
    for (const a of await DB.todos('atividades')) { const s = mapa[a.servicoId];
      if (s && s.status === 'andamento' && a.status !== 'concluida' && a.prazo && a.prazo <= Orc.addDias(h, 1))
        out.push({ texto: `${a.prazo < h ? 'Prazo vencido' : 'Prazo próximo'} (${data(a.prazo)}): ${a.descricao} — ${nome[s.clienteId] || ''}.`, href: '#/servico?id=' + s.id, acao: 'Abrir', urgente: a.prazo < h }); }
    return out;
  });
  App.rota('servicos', { titulo: 'Serviços', render: lista });
  App.rota('servico', { titulo: 'Serviço', nav: 'servicos', render: detalhe });
  App.rota('os-interna', { titulo: 'OS interna', nav: 'servicos', render: osInterna });
  App.rota('os-terceiro', { titulo: 'OS do terceirizado', nav: 'servicos', render: osTerceiro });
  return { criarDeOrcamento, rotulo };
})();
