// Etapa 2 (v1.9): agenda de visitas com calendário, listas coloridas e visões separadas.
const Agenda = (() => {
  const { esc, data, toast, confirmar, formulario, hoje } = App;
  const ST = { agendada: 'Agendada', realizada: 'Realizada', cancelada: 'Cancelada' };
  const ROT = { prox: 'Próxima', hoje: 'Hoje', atr: 'Atrasada', real: 'Realizada', canc: 'Cancelada' };
  const porNome = (a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR');
  const asc = (a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || '')), desc = (a, b) => asc(b, a);
  const cat = (v, h) => v.status === 'cancelada' ? 'canc' : v.status === 'realizada' ? 'real' : v.data === h ? 'hoje' : v.data < h ? 'atr' : 'prox';
  const addMes = (ym, n) => { const [y, m] = ym.split('-').map(Number), d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const diaSem = iso => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long' });
  let vis = 'cal', calMes = null, calDia = null;

  // cartão de uma visita (usado na Agenda e dentro do pedido); o clique é tratado por quem exibe
  const linha = (v, cm, h, comData) => {
    const c = cat(v, h), end = (v.endereco || cm[v.clienteId]?.endereco || '').split('\n')[0];
    return `<div class="vis v-${c}" data-vid="${v.id}" role="button" tabindex="0"><div><b>${comData ? data(v.data) + ' · ' : ''}${esc(v.hora || '--:--')} · ${esc(cm[v.clienteId]?.nome || '?')}</b><small>${esc([end, v.obs].filter(Boolean).join(' · '))}</small></div><span class="etq e-${c}">${ROT[c]}</span></div>`;
  };

  async function nova(ini = {}, v = null) { // devolve true se salvou
    const [cs, ss] = await Promise.all([DB.todos('clientes'), DB.todos('servicos')]);
    if (!cs.length) { toast('Cadastre um cliente primeiro.'); return false; }
    const nome = Object.fromEntries(cs.map(c => [c.id, c.nome]));
    const r = await formulario(v ? 'Editar visita' : 'Nova visita', [
      { nome: 'clienteId', rotulo: 'Cliente', tipo: 'select', opcoes: cs.sort(porNome).map(c => [c.id, c.nome]) },
      { nome: 'servicoId', rotulo: 'Serviço (opcional)', tipo: 'select', opcoes: [['', '— nenhum —'], ...ss.filter(s => s.status === 'andamento' || s.id === v?.servicoId).map(s => [s.id, `${Srv.rotulo(s)} · ${nome[s.clienteId] || ''}`])] },
      { nome: 'data', rotulo: 'Data', tipo: 'date', padrao: hoje(), obrig: true }, { nome: 'hora', rotulo: 'Hora', tipo: 'time', padrao: '09:00' },
      { nome: 'endereco', rotulo: 'Endereço (vazio = endereço do cliente)', tipo: 'textarea' }, { nome: 'obs', rotulo: 'Observações', tipo: 'textarea' },
      { nome: 'status', rotulo: 'Situação', tipo: 'select', opcoes: Object.entries(ST), padrao: 'agendada' }], { ...ini, ...(v || {}) });
    if (!r) return false;
    await DB.salvar('visitas', { ...ini, ...(v || {}), ...r, clienteId: +r.clienteId, servicoId: r.servicoId ? +r.servicoId : null }); return true;
  }

  // abre a ficha da visita com as ações; devolve true se algo mudou
  async function abrir(id) {
    const v = await DB.obter('visitas', id); if (!v) return false;
    const c = (await DB.obter('clientes', v.clienteId)) || {}, end = v.endereco || c.endereco || '', k = cat(v, hoje());
    const f = await Cad.ficha(`${data(v.data)} ${v.hora || ''}`, `<p><span class="etq e-${k}">${ROT[k]}</span></p><p><b>${esc(c.nome || '')}</b>${c.telefone ? ' · ' + esc(c.telefone) : ''}</p>${end ? `<p>${esc(end).replace(/\n/g, '<br>')}</p>` : ''}${v.obs ? `<p>${esc(v.obs)}</p>` : ''}` +
      ((v.endereco ? Cad.mapa(v.endereco) : Cad.mapaCliente(c)) ? `<a class="btn" target="_blank" rel="noopener" href="${esc(v.endereco ? Cad.mapa(v.endereco) : Cad.mapaCliente(c))}">📍 Abrir no Google Maps</a>` : '') + (c.telefone ? `<a class="btn sec" target="_blank" rel="noopener" href="${Cad.zap(c.telefone)}">Chamar no WhatsApp</a>` : ''),
      [...(v.status === 'agendada' ? [['realizada', 'Marcar como realizada', 'sec'], ['cancelada', 'Cancelar visita', 'sec']] : [['agendada', 'Reagendar (voltar para agendada)', 'sec']]), ['editar', 'Editar', 'sec'], ['excluir', 'Excluir', 'perigo']]);
    if (ST[f]) { v.status = f; await DB.salvar('visitas', v); return true; }
    if (f === 'editar') return nova({}, v);
    if (f === 'excluir' && await confirmar('Excluir esta visita?', 'Excluir', true)) { await DB.excluir('visitas', v.id); return true; }
    return false;
  }

  async function tela(el) {
    const [vs, cs] = await Promise.all([DB.todos('visitas'), DB.todos('clientes')]), cm = Object.fromEntries(cs.map(c => [c.id, c])), h = hoje();
    if (!calMes) { calMes = h.slice(0, 7); calDia = h; }
    const ag = vs.filter(v => v.status === 'agendada');
    const L = { prox: [...ag.filter(v => v.data < h).sort(asc), ...ag.filter(v => v.data > h).sort(asc)], hoje: vs.filter(v => v.data === h).sort(asc), real: vs.filter(v => v.status === 'realizada').sort(desc), canc: vs.filter(v => v.status === 'cancelada').sort(desc) };
    const chips = [['cal', 'Calendário', null, ''], ['prox', 'Próximas', L.prox.length, 'v-prox'], ['hoje', 'Hoje', L.hoje.length, 'v-hoje'], ['real', 'Realizadas', L.real.length, 'v-real'], ['canc', 'Canceladas', L.canc.length, 'v-canc']];
    const VAZIO = { prox: 'Nenhuma visita agendada.', hoje: 'Nenhuma visita hoje.', real: 'Nenhuma visita realizada ainda.', canc: 'Nenhuma visita cancelada.' };
    let corpo;
    if (vis === 'cal') {
      const [y, m] = calMes.split('-').map(Number), nd = new Date(y, m, 0).getDate(), off = new Date(y, m - 1, 1).getDay(), pd = {};
      vs.forEach(v => { (pd[v.data] = pd[v.data] || []).push(v); });
      const cel = Array.from({ length: nd }, (_, i) => { const iso = `${calMes}-${String(i + 1).padStart(2, '0')}`, l = (pd[iso] || []).sort(asc);
        return `<button data-dia="${iso}" class="${iso === h ? 'hj' : ''} ${iso === calDia ? 'sel' : ''}" aria-label="${i + 1}${l.length ? ', ' + l.length + ' visita(s)' : ''}">${i + 1}<span class="dots">${l.slice(0, 4).map(v => `<i class="dot v-${cat(v, h)}"></i>`).join('')}${l.length > 4 ? '<small>+</small>' : ''}</span></button>`; });
      const doDia = (pd[calDia] || []).sort(asc);
      corpo = `<div class="card"><div class="calhead"><button data-nav="-1" aria-label="Mês anterior">‹</button><b style="text-transform:capitalize">${new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</b><button data-nav="1" aria-label="Próximo mês">›</button></div>
<div class="cal">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(d => `<span class="dow">${d}</span>`).join('')}${'<span></span>'.repeat(off)}${cel.join('')}</div>
<button class="btn mini sec" style="margin-top:10px" data-hoje>Ir para hoje</button></div>
<h2 class="dia" style="text-transform:capitalize">${diaSem(calDia)}, ${data(calDia)}</h2>${doDia.map(v => linha(v, cm, h)).join('') || '<p class="dica">Nenhuma visita neste dia.</p>'}
<button class="btn sec" data-n>+ Nova visita neste dia</button>`;
    } else {
      let ult = '';
      corpo = L[vis].map(v => { const t = v.data !== ult ? `<h2 class="dia" style="text-transform:capitalize">${diaSem(v.data)}, ${data(v.data)}</h2>` : ''; ult = v.data; return t + linha(v, cm, h); }).join('') || `<div class="card vazio">${VAZIO[vis]}</div>`;
    }
    el.innerHTML = `<button class="btn" data-n>Nova visita</button>
<div class="chips" style="margin-top:12px">${chips.map(([k, n, q, cls]) => `<button class="chip ${cls} ${vis === k ? 'on' : ''}" data-v="${k}">${n}${q != null ? ` <b>${q}</b>` : ''}</button>`).join('')}</div>
<div style="margin-top:12px">${corpo}</div>
<div class="legenda">${['prox', 'hoje', 'atr', 'real', 'canc'].map(c => `<span class="etq e-${c}">${ROT[c]}</span>`).join('')}</div>`;
    el.onclick = async e => {
      const t = e.target, chip = t.closest('[data-v]'), nav = t.closest('[data-nav]'), dia = t.closest('[data-dia]'), vid = t.closest('[data-vid]');
      if (chip) { vis = chip.dataset.v; return tela(el); }
      if (nav) { calMes = addMes(calMes, +nav.dataset.nav); calDia = calMes === h.slice(0, 7) ? h : calMes + '-01'; return tela(el); }
      if (t.closest('[data-hoje]')) { calMes = h.slice(0, 7); calDia = h; return tela(el); }
      if (dia) { calDia = dia.dataset.dia; return tela(el); }
      if (t.closest('[data-n]')) { if (await nova(vis === 'cal' ? { data: calDia } : {})) tela(el); return; }
      if (vid && await abrir(+vid.dataset.vid)) tela(el);
    };
    el.onkeydown = e => { if (e.key === 'Enter' && e.target.dataset?.vid) e.target.click(); };
  }

  App.provedoresLembrete.push(async () => {
    const h = hoje(), am = Orc.addDias(h, 1), cm = Object.fromEntries((await DB.todos('clientes')).map(c => [c.id, c.nome]));
    return (await DB.todos('visitas')).filter(v => v.status === 'agendada' && (v.data <= am)).sort(asc)
      .map(v => ({ texto: `${v.data < h ? 'Visita atrasada' : v.data === h ? 'Visita hoje' : 'Visita amanhã'} ${v.hora || ''} — ${cm[v.clienteId] || ''}${v.data < h ? ' (' + data(v.data) + ')' : ''}`, href: '#/agenda', acao: 'Abrir agenda' }));
  });
  App.rota('agenda', { titulo: 'Agenda', render: tela });
  return { nova, abrir, linha, cat, asc, desc };
})();
