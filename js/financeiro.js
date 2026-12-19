// Etapa 6: financeiro (recebimentos totais/parciais, repasses) e relatórios mensais.
const Fin = (() => {
  const { esc, moeda, data, toast, confirmar, formulario, hoje } = App;
  const FORMAS = [['dinheiro', 'Dinheiro'], ['pix', 'Pix'], ['cartao', 'Cartão'], ['transferencia', 'Outros (transferência etc.)']], FN = Object.fromEntries(FORMAS);
  const soma = a => a.reduce((x, y) => x + y, 0), arred = v => Math.round(v * 100) / 100 + 0; // + 0 evita "-R$ 0,00"
  const param = k => new URLSearchParams(location.hash.split('?')[1] || '').get(k);
  const mapa = l => Object.fromEntries(l.map(x => [x.id, x]));
  const tudo = async () => { const [ss, rs, ps, ats, ex, cs, os] = await Promise.all(['servicos', 'recebimentos', 'pagamentos', 'atividades', 'executores', 'clientes', 'orcamentos'].map(s => DB.todos(s))); return { ss, rs, ps, ats, ex: mapa(ex), cm: mapa(cs), om: mapa(os) }; };
  const L = (r, v, b) => `<div class="linha"><span>${r}</span>${b ? `<b>${v}</b>` : `<span>${v}</span>`}</div>`;

  const padroesPag = o => ({ dinheiro: { forma: 'dinheiro' }, pix: { forma: 'pix' }, debito: { forma: 'cartao', tipoCartao: 'debito' }, credito: { forma: 'cartao', tipoCartao: 'credito', parcelas: o.pagParcelas || 1 } })[o.pagForma] || {};
  const rotForma = r => r.forma === 'cartao' && r.tipoCartao === 'credito' ? `Cartão de crédito ${r.parcelas || 1}x` : r.forma === 'cartao' && r.tipoCartao === 'debito' ? 'Cartão de débito' : (FN[r.forma] || FK[r.forma] || '');
  // Formulário único de recebimento (pedido e serviço): forma → (cartão: débito/crédito → parcelas). Devolve o registro pronto ou null.
  async function formPagamento(base, o = {}) {
    let ini = null;
    for (;;) {
      const fixo = !!o.fixoRecebido, v = ini || { valor: o.valor, ...(o.padroes || {}), ...(base || {}) };
      const r = await formulario(o.titulo || 'Registrar pagamento', [
        { nome: 'valor', rotulo: 'Valor (R$)', tipo: 'number', obrig: true },
        { nome: 'forma', rotulo: 'Forma de pagamento', tipo: 'select', opcoes: FORMAS, padrao: 'pix' },
        { nome: 'tipoCartao', rotulo: 'Tipo do cartão', tipo: 'select', opcoes: [['debito', 'Débito'], ['credito', 'Crédito']], padrao: 'debito', mostrarSe: 'forma', eq: 'cartao', grupo: true },
        { nome: 'parcelas', rotulo: 'Número de parcelas', tipo: 'number', padrao: 1, mostrarSe: 'tipoCartao', eq: 'credito', grupo: true },
        ...(fixo ? [{ nome: 'dataRecebida', rotulo: 'Data do pagamento', tipo: 'date', padrao: hoje() }] : [
          { nome: 'status', rotulo: 'Situação', tipo: 'select', opcoes: [['recebido', 'Já recebido'], ['previsto', 'Previsto (a receber)']], padrao: 'recebido' },
          { nome: 'dataRecebida', rotulo: 'Data do pagamento', tipo: 'date', padrao: hoje(), mostrarSe: 'status', eq: 'recebido' },
          { nome: 'vencimento', rotulo: 'Vencimento', tipo: 'date', mostrarSe: 'status', eq: 'previsto' }])], v);
      if (!r) return null;
      const st = fixo ? 'recebido' : r.status;
      if (st === 'previsto' && !r.vencimento) { toast('Informe o vencimento.'); ini = r; continue; }
      const cartao = r.forma === 'cartao', cred = cartao && r.tipoCartao === 'credito';
      return { ...(base || {}), valor: r.valor, forma: r.forma, status: st, dataRecebida: st === 'recebido' ? (r.dataRecebida || hoje()) : null, vencimento: st === 'previsto' ? r.vencimento : (base?.vencimento || null),
        tipoCartao: cartao ? r.tipoCartao : null, parcelas: cred ? Math.max(1, Math.floor(r.parcelas || 1)) : null };
    }
  }

  // Saldos de um serviço. Repasse devido = soma do repasse das atividades de cada executor (exceto o dono).
  function calc(s, rs, ats, ps, ex) {
    const recebido = soma(rs.filter(r => r.status === 'recebido').map(r => +r.valor || 0)), previsto = soma(rs.filter(r => r.status === 'previsto').map(r => +r.valor || 0));
    const porEx = {};
    for (const a of ats) { const e = ex[a.executorId]; if (!e || e.tipo === 'dono') continue; (porEx[a.executorId] = porEx[a.executorId] || { devido: 0, pago: 0 }).devido += +a.repasse || 0; }
    for (const p of ps) (porEx[p.executorId] = porEx[p.executorId] || { devido: 0, pago: 0 }).pago += +p.valor || 0;
    Object.values(porEx).forEach(x => x.saldo = arred(x.devido - x.pago));
    return { recebido, previsto, saldo: arred((s.valorTotal || 0) - recebido), porEx };
  }

  // ---------- financeiro de um serviço
  async function servico(el) {
    const id = +param('id'), s = await DB.obter('servicos', id); if (!s) return el.innerHTML = '<div class="alerta">Serviço não encontrado.</div>';
    const [rs, ats, ps, exl, cl] = await Promise.all([DB.porIndice('recebimentos', 'servicoId', id), DB.porIndice('atividades', 'servicoId', id), DB.porIndice('pagamentos', 'servicoId', id), DB.todos('executores'), DB.obter('clientes', s.clienteId)]);
    const ex = mapa(exl), c = calc(s, rs, ats, ps, ex), h = hoje(), qd = await Desp.quadroServico(s, ats, ex);
    rs.sort((a, b) => (a.vencimento || a.dataRecebida || '').localeCompare(b.vencimento || b.dataRecebida || ''));
    const rotSaldo = x => x.devido > 0.005 ? (x.saldo < -0.005 ? 'Pago a mais ' + moeda(-x.saldo) : moeda(x.saldo)) : 'Pago ' + moeda(x.pago);
    const cartaoEx = (tipo, titulo, vazio, cls) => { const l = Object.entries(c.porEx).filter(([eid]) => ex[eid]?.tipo === tipo);
      return `<div class="card ${cls || ''}"><h2>${titulo}</h2>${l.map(([eid, x]) => `<div class="linha" data-ex="${eid}" role="button" tabindex="0" style="cursor:pointer"><span>${esc(ex[eid]?.nome || '?')}<small>${tipo === 'terceiro' ? 'Repasse' : 'Combinado'} ${moeda(x.devido)} · pago ${moeda(x.pago)}</small></span><b>${rotSaldo(x)}</b></div>`).join('') || `<p class="dica">${vazio}</p>`}</div>`; };
    el.innerHTML = `<a class="btn sec" href="#/servico?id=${id}">← ${esc(Srv.rotulo(s))} · ${esc(cl?.nome || '')}</a>
<div class="card" style="margin-top:12px"><h2>Recebimentos</h2>${L('Valor do serviço', moeda(s.valorTotal))}${s.pagForma ? L('Forma combinada', esc(Orc.pagTexto(s, s.valorTotal))) : ''}${L('Já recebido', moeda(c.recebido))}${c.previsto ? L('Previsto (a vencer)', moeda(c.previsto)) : ''}${L('Saldo a receber', moeda(c.saldo), 1)}
  ${rs.map(r => `<div class="linha" data-rec="${r.id}" role="button" tabindex="0" style="cursor:pointer"><span>${moeda(r.valor)}<small>${r.status === 'recebido' ? 'Recebido em ' + data(r.dataRecebida) : 'Vence em ' + data(r.vencimento)} · ${rotForma(r)}</small></span><b>${r.status === 'recebido' ? 'Recebido' : r.vencimento < h ? 'Vencido' : 'Previsto'}</b></div>`).join('')}
  <button class="btn" data-a="novo">+ Registrar recebimento</button><button class="btn sec" data-a="parcelas">Gerar parcelas previstas</button></div>
${cartaoEx('terceiro', 'Repasses a terceirizados', 'Nenhum terceirizado neste serviço.', 'bloco-terc')}${cartaoEx('auxiliar', 'Pagamentos a auxiliares', 'Nenhum auxiliar neste serviço.')}
${qd.html}`;

    const formaPad = padroesPag(s).forma || 'pix';
    const gravaRec = async (base, titulo, fixo) => {
      const o = await formPagamento(base, { titulo, fixoRecebido: fixo, valor: c.saldo > 0 ? c.saldo : '', padroes: padroesPag(s) }); if (!o) return false;
      await DB.salvar('recebimentos', { ...o, servicoId: id }); return true;
    };
    const pagar = async eid => {
      const x = calc(s, rs, ats, await DB.porIndice('pagamentos', 'servicoId', id), ex).porEx[eid];
      const r = await formulario('Registrar pagamento a ' + (ex[eid]?.nome || ''), [{ nome: 'valor', rotulo: 'Valor (R$)', tipo: 'number', obrig: true, padrao: x && x.saldo > 0 ? x.saldo : '' }, { nome: 'data', rotulo: 'Data', tipo: 'date', padrao: h, obrig: true },
        { nome: 'forma', rotulo: 'Forma', tipo: 'select', opcoes: FORMAS, padrao: 'pix' },
        { nome: 'tipoCartao', rotulo: 'Tipo do cartão', tipo: 'select', opcoes: [['debito', 'Débito'], ['credito', 'Crédito']], padrao: 'debito', mostrarSe: 'forma', eq: 'cartao', grupo: true },
        { nome: 'parcelas', rotulo: 'Número de parcelas', tipo: 'number', padrao: 1, mostrarSe: 'tipoCartao', eq: 'credito', grupo: true }, { nome: 'obs', rotulo: 'Observação' }]);
      if (r) { const ct = r.forma === 'cartao', cr = ct && r.tipoCartao === 'credito';
        await DB.salvar('pagamentos', { ...r, tipoCartao: ct ? r.tipoCartao : null, parcelas: cr ? Math.max(1, Math.floor(r.parcelas || 1)) : null, servicoId: id, executorId: +eid }); }
    };
    el.onclick = async e => {
      const rd = await qd.clique(e); if (rd !== null) { if (rd) App.ir(); return; }
      const b = e.target.closest('[data-a]'), rr = e.target.closest('[data-rec]'), re = e.target.closest('[data-ex]');
      if (b?.dataset.a === 'novo') { if (await gravaRec(null, 'Novo recebimento')) App.ir(); }
      else if (b?.dataset.a === 'parcelas') {
        const resto = Math.max(0, arred((s.valorTotal || 0) - c.recebido - c.previsto));
        const r = await formulario('Gerar parcelas previstas', [{ nome: 'valor', rotulo: 'Valor total a parcelar (R$)', tipo: 'number', obrig: true, padrao: resto }, { nome: 'n', rotulo: 'Número de parcelas', tipo: 'number', obrig: true, padrao: s.pagForma === 'credito' ? (s.pagParcelas || 1) : 2 },
          { nome: 'primeira', rotulo: 'Vencimento da 1ª parcela', tipo: 'date', obrig: true, padrao: h }, { nome: 'intervalo', rotulo: 'Intervalo entre parcelas (meses)', tipo: 'number', obrig: true, padrao: 1 }, { nome: 'forma', rotulo: 'Forma', tipo: 'select', opcoes: FORMAS, padrao: formaPad }]);
        if (!r || !(r.n >= 1) || !(r.valor > 0)) return;
        const n = Math.floor(r.n), base = Math.floor(r.valor * 100 / n) / 100;
        for (let i = 0; i < n; i++) await DB.salvar('recebimentos', { servicoId: id, status: 'previsto', forma: r.forma, vencimento: Orc.addPeriodo(r.primeira, i * (r.intervalo || 1), 'meses'), valor: i < n - 1 ? base : arred(r.valor - base * (n - 1)) });
        toast(n + ' parcelas criadas.'); App.ir();
      }
      else if (rr) {
        const r = rs.find(x => x.id == rr.dataset.rec);
        const v = await Cad.ficha(moeda(r.valor), `<p>${r.status === 'recebido' ? 'Recebido em ' + data(r.dataRecebida) : 'Vence em ' + data(r.vencimento)} · ${rotForma(r)}</p>`,
          [...(r.status === 'previsto' ? [['receber', 'Registrar como recebido', '']] : []), ['editar', 'Editar', 'sec'], ['excluir', 'Excluir', 'perigo']]);
        if (v === 'receber') { if (!await gravaRec(r, 'Registrar recebimento', true)) return; }
        else if (v === 'editar') { if (!await gravaRec(r, 'Editar recebimento')) return; }
        else if (v === 'excluir' && await confirmar('Excluir este recebimento?', 'Excluir', true)) await DB.excluir('recebimentos', r.id);
        else return;
        App.ir();
      }
      else if (re) {
        const eid = re.dataset.ex;
        for (;;) {
          const pl = (await DB.porIndice('pagamentos', 'servicoId', id)).filter(p => p.executorId == eid).sort((a, b) => b.data.localeCompare(a.data)), x = calc(s, rs, ats, pl, ex).porEx[eid] || { devido: 0, pago: 0, saldo: 0 };
          const v = await Cad.ficha(ex[eid]?.nome || '', L('Devido', moeda(x.devido)) + L('Já pago', moeda(x.pago)) + L('Saldo a pagar', moeda(x.saldo), 1) + `<h2 style="margin-top:14px">Pagamentos</h2>` +
            (pl.map(p => `<div class="linha"><span>${moeda(p.valor)}<small>${data(p.data)} · ${rotForma(p)}${p.obs ? ' · ' + esc(p.obs) : ''}</small></span><button value="delp:${p.id}" class="btn mini sec">Excluir</button></div>`).join('') || '<p class="dica">Nenhum pagamento registrado.</p>'), [['pagar', 'Registrar pagamento', '']]);
          if (v === 'pagar') await pagar(eid); else if (v.startsWith('delp:') && await confirmar('Excluir este pagamento?', 'Excluir', true)) await DB.excluir('pagamentos', +v.slice(5)); else break;
        }
        App.ir();
      }
    };
  }

  // ---------- movimento do período, separado por forma de pagamento
  // chave da forma: cartão vira débito/crédito; formas de despesa sem par (boleto, transferência) ficam como estão
  const FK = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Cartão de débito', credito: 'Cartão de crédito', cartao: 'Cartão', boleto: 'Boleto', transferencia: 'Outros (transferência etc.)' }, ORDEM_FK = Object.keys(FK);
  const chaveForma = r => r.forma === 'cartao' && (r.tipoCartao === 'debito' || r.tipoCartao === 'credito') ? r.tipoCartao : (FK[r.forma] ? r.forma : 'transferencia');
  const porForma = l => { const g = {}; l.forEach(x => (g[chaveForma(x)] = g[chaveForma(x)] || []).push(x)); return ORDEM_FK.filter(k => g[k]).map(k => [k, FK[k], g[k], soma(g[k].map(x => +x.valor || 0))]); };
  // d = resultado de tudo() + despesas. Devolve as listas do período e a origem de cada recebimento (pedido ou serviço avulso).
  function movimento(d, ini, fim) {
    const sm = mapa(d.ss), dentro = x => !!x && x >= ini && x <= fim;
    const origem = r => r.orcamentoId || sm[r.servicoId]?.orcamentoId ? 'pedido' : 'avulso';
    const rec = d.rs.filter(r => r.status === 'recebido' && dentro(r.dataRecebida)).sort((a, b) => a.dataRecebida.localeCompare(b.dataRecebida));
    const pag = d.ps.filter(p => dentro(p.data)).sort((a, b) => a.data.localeCompare(b.data));
    const desp = (d.dsp || []).filter(x => dentro(x.data)).sort((a, b) => a.data.localeCompare(b.data));
    const pagT = pag.filter(p => d.ex[p.executorId]?.tipo === 'terceiro'), pagA = pag.filter(p => d.ex[p.executorId]?.tipo !== 'terceiro');
    const t = l => arred(soma(l.map(x => +x.valor || 0)));
    return { rec, pag, pagT, pagA, desp, origem, recPed: t(rec.filter(r => origem(r) === 'pedido')), recAv: t(rec.filter(r => origem(r) === 'avulso')),
      totRec: t(rec), totPagT: t(pagT), totPagA: t(pagA), totDesp: t(desp), saldo: arred(t(rec) - t(pag) - t(desp)) };
  }
  let per = null; // período escolhido (criado na primeira abertura: mês atual)
  // grupos por forma, cada um abre a lista dos lançamentos
  const blocoFormas = (l, linhaDe, vazio) => porForma(l).map(([k, n, itens, v]) => `<details class="forma f-${k}"><summary><span>${esc(n)} <small>${itens.length} ${itens.length === 1 ? 'lançamento' : 'lançamentos'}</small></span><b>${moeda(v)}</b></summary>${itens.map(linhaDe).join('')}</details>`).join('') || `<p class="dica">${vazio}</p>`;

  // ---------- visão geral
  async function principal(el) {
    per = per || App.novoPeriodo(); const d = await tudo(); d.dsp = await DB.todos('despesas');
    const { ss, rs, ps, ats, ex, cm, om } = d, h = hoje(), iv = App.intervalo(per), mv = movimento(d, iv.ini, iv.fim); let aReceber = 0, aRepT = 0, aRepA = 0; const saldos = [], reps = [];
    for (const s of ss.filter(x => x.status !== 'cancelado')) {
      const c = calc(s, rs.filter(r => r.servicoId === s.id), ats.filter(a => a.servicoId === s.id), ps.filter(p => p.servicoId === s.id), ex);
      if (c.saldo > 0.005) { aReceber += c.saldo; saldos.push({ s, c }); }
      for (const [eid, x] of Object.entries(c.porEx)) if (x.saldo > 0.005) { if (ex[eid]?.tipo === 'terceiro') aRepT += x.saldo; else aRepA += x.saldo; reps.push({ s, eid, x }); }
    }
    const sm = mapa(ss), prev = rs.filter(r => r.status === 'previsto' && sm[r.servicoId] && sm[r.servicoId].status !== 'cancelado').sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    const link = (s, esq, dir) => `<a class="linha" href="#/fin-servico?id=${s.id}"><span>${esq}</span><b>${dir}</b></a>`, nome = s => esc(`${Srv.rotulo(s)} · ${cm[s.clienteId]?.nome || ''}`);
    const smx = mapa(ss), quem = r => { const s = smx[r.servicoId], o = om[r.orcamentoId] || (s && om[s.orcamentoId]); return esc(`${o ? 'Pedido ' + o.numero : s ? 'Avulso ' + Srv.rotulo(s) : ''} · ${cm[(s || o)?.clienteId]?.nome || ''}`); };
    const hrefRec = r => r.servicoId ? '#/fin-servico?id=' + r.servicoId : '#/orcamento?id=' + r.orcamentoId;
    const linRec = r => `<a class="linha" href="${hrefRec(r)}"><span>${quem(r)}<small>${data(r.dataRecebida)} · ${mv.origem(r) === 'pedido' ? 'Pedido' : 'Serviço avulso'} · ${esc(rotForma(r))}</small></span><b>${moeda(r.valor)}</b></a>`;
    const linPag = p => `<a class="linha" href="#/fin-servico?id=${p.servicoId}"><span>${esc(ex[p.executorId]?.nome || '?')}<small>${data(p.data)} · ${smx[p.servicoId] ? esc(Srv.rotulo(smx[p.servicoId]) + ' · ' + (cm[smx[p.servicoId].clienteId]?.nome || '')) : ''} · ${esc(rotForma(p))}</small></span><b>${moeda(p.valor)}</b></a>`;
    const linDesp = x => `<div class="linha"><span>${esc(x.descricao)}<small>${data(x.data)} · ${esc(Desp.CN[x.categoria] || '')} · ${esc(rotForma(x))}</small></span><b>${moeda(x.valor)}</b></div>`;
    const rotPer = iv.rotulo.charAt(0).toUpperCase() + iv.rotulo.slice(1), saidas = arred(mv.totPagT + mv.totPagA + mv.totDesp);
    el.innerHTML = `${App.seletorPeriodo(per)}
<div class="card saldo"><span class="rot">Saldo de ${esc(per.modo === 'mes' ? iv.rotulo : rotPer)}</span><strong class="v${mv.saldo < 0 ? ' neg' : ''}">${moeda(mv.saldo)}</strong>
  <div class="par"><span>Recebido<b>${moeda(mv.totRec)}</b></span><span>Saídas<b>${moeda(saidas)}</b></span></div></div>
<div class="card"><h2>Movimento: ${esc(rotPer)}</h2>${L('Recebido de pedidos', moeda(mv.recPed))}${L('Recebido de serviços avulsos', moeda(mv.recAv))}${L('Total recebido', moeda(mv.totRec), 1)}
  ${L('(−) Pago a terceirizados', moeda(mv.totPagT))}${L('(−) Pago a auxiliares', moeda(mv.totPagA))}${L('(−) Despesas', moeda(mv.totDesp))}${L('Saldo do período', moeda(mv.saldo), 1)}</div>
<div class="card"><h2>Recebido por forma de pagamento</h2>${blocoFormas(mv.rec, linRec, 'Nenhum recebimento no período.')}</div>
<div class="card"><h2>Pago a terceirizados por forma</h2>${blocoFormas(mv.pagT, linPag, 'Nenhum pagamento a terceirizados no período.')}</div>
${mv.pagA.length ? `<div class="card"><h2>Pago a auxiliares por forma</h2>${blocoFormas(mv.pagA, linPag, '')}</div>` : ''}
${mv.desp.length ? `<div class="card"><h2>Despesas por forma</h2>${blocoFormas(mv.desp, linDesp, '')}<a class="btn mini sec" style="margin-top:10px" href="#/despesas">Abrir despesas</a></div>` : ''}
<div class="card"><h2>Pendências (todas as datas)</h2>${L('A receber (saldo dos serviços)', moeda(aReceber), 1)}${L('Parcelas vencidas', moeda(soma(prev.filter(r => r.vencimento < h).map(r => r.valor))), 1)}${L('A repassar aos terceirizados', moeda(aRepT), 1)}${L('A pagar a auxiliares', moeda(aRepA), 1)}</div>
<div class="card"><h2>Recebimentos previstos</h2>${prev.map(r => link(sm[r.servicoId], `${nome(sm[r.servicoId])}<small>${r.vencimento < h ? 'Vencido em ' : 'Vence em '}${data(r.vencimento)}</small>`, moeda(r.valor))).join('') || '<p class="dica">Nenhuma parcela prevista.</p>'}</div>
${[['terceiro', 'Repasses a terceirizados'], ['auxiliar', 'Pagamentos a auxiliares']].map(([t, tt]) => `<div class="card"><h2>${tt}</h2>${reps.filter(r => ex[r.eid]?.tipo === t).map(({ s, eid, x }) => link(s, `${esc(ex[eid]?.nome || '?')}<small>${nome(s)}</small>`, moeda(x.saldo))).join('') || '<p class="dica">Nada a pagar.</p>'}</div>`).join('')}`;
    App.ligarPeriodo(el, per, () => principal(el));
  }

  // ---------- relatórios: Sintético (só totais) ou Analítico (totais + todos os lançamentos), para qualquer período
  let perRel = null, tipoRel = 'sintetico';
  async function relatorios(el) {
    perRel = perRel || App.novoPeriodo();
    const d = await tudo(), { ss, rs, ps, ats, ex, cm, om } = d, dsp = d.dsp = await DB.todos('despesas'), [vs, os, oats, omats] = await Promise.all(['visitas', 'orcamentos', 'orcamentoAtividades', 'orcamentoMateriais'].map(x => DB.todos(x)));
    const sm = mapa(ss), iv = App.intervalo(perRel), { ini, fim } = iv, dentro = x => !!x && x >= ini && x <= fim, e = App.cfg, an = tipoRel === 'analitico';
    const mv = movimento(d, ini, fim), tot = l => arred(soma(l.map(x => +x.valor || 0)));
    const fimDe = s => s.status === 'concluido' ? s.dataConclusao : s.status === 'cancelado' ? (s.dataCancelamento || s.dataInicio) : null;
    const lista = ss.filter(s => (s.dataInicio || '') <= fim && (!fimDe(s) || fimDe(s) >= ini));
    const conc = ss.filter(s => s.status === 'concluido' && dentro(s.dataConclusao)), canc = ss.filter(s => s.status === 'cancelado' && dentro(fimDe(s)));
    const ativos = lista.filter(s => !fimDe(s) || fimDe(s) > fim), prest = lista.filter(s => !(s.status === 'cancelado' && fimDe(s) <= fim));
    const pend = rs.filter(r => r.status === 'previsto' && dentro(r.vencimento)), cl = s => s ? esc(`${Srv.rotulo(s)} · ${cm[s.clienteId]?.nome || ''}`) : '';
    const tr = o => `<div class="linha"><span>${o.e}<small>${o.s}</small></span><b>${o.d}</b></div>`;
    const sit = s => s.status === 'concluido' ? 'Concluído em ' + data(s.dataConclusao) + (dentro(s.dataConclusao) ? '' : ' (depois)') : fimDe(s) && fimDe(s) <= fim ? 'Encerrado' : 'Em andamento';
    const rotExec = x => !x ? '?' : x.tipo === 'terceiro' ? 'TERCEIRIZADO: ' + x.nome : x.tipo === 'auxiliar' ? 'Auxiliar: ' + x.nome : 'Você (dono)';
    const atsDe = s => ats.filter(a => a.servicoId === s.id).sort((a, b) => a.id - b.id);
    const quemFez = s => `<div class="dica" style="margin:0 0 10px 8px">${atsDe(s).map(a => `• ${esc(a.descricao)} — ${ex[a.executorId]?.tipo === 'terceiro' ? '<b>' + esc(rotExec(ex[a.executorId])) + '</b> (repasse ' + moeda(a.repasse) + ')' : esc(rotExec(ex[a.executorId]))}`).join('<br>') || 'Sem atividades.'}</div>`;
    const atsPer = prest.flatMap(atsDe), nTerc = atsPer.filter(a => ex[a.executorId]?.tipo === 'terceiro').length, porEx = {}, pagoEx = {};
    atsPer.forEach(a => { const o = porEx[a.executorId] = porEx[a.executorId] || { n: 0, v: 0, r: 0 }; o.n++; o.v += +a.valor || 0; o.r += +a.repasse || 0; });
    mv.pag.forEach(p => pagoEx[p.executorId] = (pagoEx[p.executorId] || 0) + (+p.valor || 0));
    const dGer = mv.desp.filter(x => !x.servicoId), dSrv = mv.desp.filter(x => x.servicoId);
    const custoConc = conc.map(s => ({ s, c: Desp.custo(s, atsDe(s), dsp.filter(x => x.servicoId === s.id), ex) }));
    // pedidos criados no período, por situação
    const peds = os.filter(o => dentro(o.data)).sort((a, b) => a.numero.localeCompare(b.numero)), totO = o => Orc.calcular(o, oats.filter(a => a.orcamentoId === o.id), omats.filter(m => m.orcamentoId === o.id), ex).total;
    const pedSt = Object.keys(Orc.STATUS).map(k => [k, peds.filter(o => o.status === k)]).filter(([, l]) => l.length);
    const visP = vs.filter(v => dentro(v.data)), vCont = k => visP.filter(v => v.status === k).length;
    const formasRec = porForma(mv.rec), formasPag = porForma(mv.pag);
    const totaisForma = l => l.map(([k, n, it, v]) => `<div class="linha forma-tot f-${k}"><span>${esc(n)}<small>${it.length} ${it.length === 1 ? 'lançamento' : 'lançamentos'}</small></span><b>${moeda(v)}</b></div>`).join('') || '<p class="dica">Nenhum lançamento.</p>';
    const lucroSoma = arred(soma(custoConc.map(x => x.c.lucro)));
    const rotulo = iv.rotulo.charAt(0).toUpperCase() + iv.rotulo.slice(1);

    const sintetico = `<h3>Pedidos (criados no período)</h3>${L('Pedidos criados', peds.length + ' · ' + moeda(soma(peds.map(totO))), 1)}${pedSt.map(([k, l]) => L(`<span class="etq st s-${k}">${Orc.STATUS[k]}</span>`, l.length + ' · ' + moeda(soma(l.map(totO))))).join('')}
<h3>Serviços</h3>${L('Prestados no período', prest.length, 1)}${L('Concluídos', conc.length + ' · ' + moeda(soma(conc.map(s => s.valorTotal || 0))), 1)}${L('Em andamento ao fim do período', ativos.length)}${L('Cancelados', canc.length)}${L('Atividades executadas por terceirizados', nTerc)}
<h3>Visitas</h3>${L('Realizadas', vCont('realizada'))}${L('Canceladas', vCont('cancelada'))}${L('Agendadas (ainda não feitas)', vCont('agendada'))}
<h3>Recebimentos</h3>${L('Recebido de pedidos', moeda(mv.recPed))}${L('Recebido de serviços avulsos', moeda(mv.recAv))}${L('Total recebido', moeda(mv.totRec), 1)}${L('Previsto a receber (vence no período)', moeda(tot(pend)))}
<h4>Recebido por forma de pagamento</h4>${totaisForma(formasRec)}
<h3>Pagamentos e despesas</h3>${L('Pago a terceirizados', moeda(mv.totPagT))}${L('Pago a auxiliares', moeda(mv.totPagA))}<h4>Pago por forma de pagamento</h4>${totaisForma(formasPag)}
${L('Despesas dos serviços', moeda(tot(dSrv)))}${L('Despesas gerais da oficina', moeda(tot(dGer)))}${mv.desp.length ? Desp.porCategoria(mv.desp).map(([n, v]) => L(`<small>${esc(n)}</small>`, moeda(v))).join('') : ''}
<h3>Resultado</h3>${L('Total recebido', moeda(mv.totRec))}${L('(−) Pago a terceiros e auxiliares', moeda(mv.totPagT + mv.totPagA))}${L('(−) Despesas', moeda(mv.totDesp))}${L('Lucro real do período', moeda(mv.saldo), 1)}
${custoConc.length ? L('Lucro somado dos serviços concluídos', moeda(lucroSoma), 1) : ''}
<p class="dica">O lucro real conta o dinheiro que entrou e saiu no período (data do recebimento, do pagamento e da despesa).</p>`;

    const analitico = !an ? '' : `<h2 class="sec-an">Detalhamento</h2>
<h3>Pedidos criados no período</h3>${peds.map(o => tr({ e: esc(`${o.numero} · ${cm[o.clienteId]?.nome || ''}`), s: `${data(o.data)} · ${esc(o.descricao || '')} · ${Orc.STATUS[o.status]}`, d: moeda(totO(o)) })).join('') || '<p class="dica">Nenhum pedido.</p>'}
<h3>Serviços prestados</h3>${prest.map(s => tr({ e: cl(s), s: esc(s.descricao || '') + ' · ' + (s.orcamentoId ? 'Pedido' : 'Avulso') + ' · ' + sit(s), d: moeda(s.valorTotal) }) + quemFez(s)).join('') || '<p class="dica">Nenhum serviço.</p>'}
${canc.length ? `<h3>Cancelados no período</h3>${canc.map(s => tr({ e: cl(s), s: esc(s.descricao || ''), d: moeda(s.valorTotal) })).join('')}` : ''}
<h3>Quem executou os serviços</h3>${Object.entries(porEx).map(([id, o]) => tr({ e: esc(rotExec(ex[id])), s: `${o.n} atividade(s) · valor das atividades ${moeda(o.v)}${ex[id]?.tipo !== 'dono' ? ' · repasse previsto ' + moeda(o.r) : ''}`, d: pagoEx[id] ? 'Pago ' + moeda(pagoEx[id]) : '' })).join('') || '<p class="dica">Nenhuma atividade.</p>'}
<h3>Recebimentos</h3>${formasRec.map(([k, n, it, v]) => `<h4>${esc(n)} · ${moeda(v)}</h4>` + it.map(r => tr({ e: cl(sm[r.servicoId]) || esc(`Pedido ${om[r.orcamentoId]?.numero || ''} · ${cm[om[r.orcamentoId]?.clienteId]?.nome || ''}`), s: data(r.dataRecebida) + ' · ' + (mv.origem(r) === 'pedido' ? 'Pedido' : 'Serviço avulso') + ' · ' + esc(rotForma(r)), d: moeda(r.valor) })).join('')).join('') || '<p class="dica">Nenhum recebimento.</p>'}
${pend.length ? `<h3>Previsto a receber</h3>${pend.sort((a, b) => a.vencimento.localeCompare(b.vencimento)).map(r => tr({ e: cl(sm[r.servicoId]), s: 'Vence em ' + data(r.vencimento) + ' · ' + esc(rotForma(r)), d: moeda(r.valor) })).join('')}` : ''}
<h3>Pagamentos a terceirizados e auxiliares</h3>${formasPag.map(([k, n, it, v]) => `<h4>${esc(n)} · ${moeda(v)}</h4>` + it.map(p => tr({ e: esc(rotExec(ex[p.executorId])), s: data(p.data) + ' · ' + cl(sm[p.servicoId]) + ' · ' + esc(rotForma(p)), d: moeda(p.valor) })).join('')).join('') || '<p class="dica">Nenhum pagamento.</p>'}
<h3>Despesas</h3>${mv.desp.map(x => tr({ e: esc(x.descricao), s: data(x.data) + ' · ' + esc(Desp.CN[x.categoria] || '') + ' · ' + esc(rotForma(x)) + ' · ' + (x.servicoId ? cl(sm[x.servicoId]) : 'Geral da oficina'), d: moeda(x.valor) })).join('') || '<p class="dica">Nenhuma despesa.</p>'}
<h3>Lucro dos serviços concluídos</h3>${custoConc.map(({ s, c }) => tr({ e: cl(s), s: `Valor ${moeda(c.valor)} · repasses ${moeda(c.repasses)} · despesas ${moeda(c.despesas)} · margem ${c.margem}`, d: moeda(c.lucro) })).join('') || '<p class="dica">Nenhum serviço concluído.</p>'}
<p class="dica">Lucro do serviço = valor do serviço − repasses combinados − despesas lançadas no serviço (de qualquer data).</p>
<h3>Visitas</h3>${visP.sort((a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || ''))).map(v => tr({ e: esc(cm[v.clienteId]?.nome || '?'), s: data(v.data) + ' ' + esc(v.hora || '') + (v.obs ? ' · ' + esc(v.obs) : ''), d: { agendada: 'Agendada', realizada: 'Realizada', cancelada: 'Cancelada' }[v.status] || '' })).join('') || '<p class="dica">Nenhuma visita.</p>'}`;

    el.innerHTML = `<div class="no-print"><div class="chips"><button class="chip ${!an ? 'on' : ''}" data-tipo="sintetico">Sintético (resumo)</button><button class="chip ${an ? 'on' : ''}" data-tipo="analitico">Analítico (detalhado)</button></div></div>
<div style="margin-top:12px">${App.seletorPeriodo(perRel)}</div>
<article class="doc">${e.empresaNome ? `<b>${esc(e.empresaNome)}</b><br>` : ''}<h2 style="margin-top:6px">Relatório ${an ? 'analítico' : 'sintético'}</h2><p style="margin:0 0 6px">Período: <b>${esc(rotulo)}</b>${perRel.modo !== 'mes' ? ` (${data(ini)} a ${data(fim)})` : ''}</p>
${sintetico}${analitico}</article>
<div class="no-print"><button class="btn sec" data-p>Imprimir / salvar como PDF</button></div>`;
    App.ligarPeriodo(el, perRel, () => relatorios(el));
    el.querySelectorAll('[data-tipo]').forEach(b => b.onclick = () => { tipoRel = b.dataset.tipo; relatorios(el); });
    el.querySelector('[data-p]').onclick = () => print();
  }

  App.provedoresLembrete.push(async () => {
    const { ss, rs, cm } = await tudo(), sm = mapa(ss), lim = Orc.addDias(hoje(), 1);
    return rs.filter(r => r.status === 'previsto' && r.vencimento <= lim && sm[r.servicoId] && sm[r.servicoId].status !== 'cancelado').sort((a, b) => a.vencimento.localeCompare(b.vencimento))
      .map(r => ({ texto: `Recebimento de ${moeda(r.valor)} (${cm[sm[r.servicoId].clienteId]?.nome || ''}) ${r.vencimento < hoje() ? 'venceu' : 'vence'} em ${data(r.vencimento)}.`, href: '#/fin-servico?id=' + r.servicoId, acao: 'Abrir', urgente: r.vencimento < hoje() }));
  });
  App.rota('financeiro', { titulo: 'Financeiro', render: principal });
  App.rota('fin-servico', { titulo: 'Financeiro do serviço', nav: 'servicos', render: servico });
  App.rota('relatorios', { titulo: 'Relatórios', render: relatorios });
  return { calc, formPagamento, padroesPag, rotForma, movimento, porForma, blocoFormas, FK };
})();
