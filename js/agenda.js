// Etapa 5b: agenda de visitas.
const Agenda = (() => {
  const { esc, data, toast, confirmar, formulario, hoje } = App;
  const ST = { agendada: 'Agendada', realizada: 'Realizada', cancelada: 'Cancelada' };
  const porNome = (a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR');
  let vis = 'proximas';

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
    await DB.salvar('visitas', { ...(v || {}), ...r, clienteId: +r.clienteId, servicoId: r.servicoId ? +r.servicoId : null }); return true;
  }

  async function tela(el) {
    const [vs, cs] = await Promise.all([DB.todos('visitas'), DB.todos('clientes')]), cm = Object.fromEntries(cs.map(c => [c.id, c])), h = hoje();
    const asc = (a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || ''));
    let l = vis === 'hoje' ? vs.filter(v => v.data === h).sort(asc) : vis === 'historico' ? vs.filter(v => v.status !== 'agendada').sort((a, b) => asc(b, a)) : vs.filter(v => v.status === 'agendada').sort(asc);
    let ult = '';
    el.innerHTML = `<button class="btn" data-n>Nova visita</button><select id="vis" style="margin-top:12px"><option value="proximas">Próximas visitas</option><option value="hoje">Hoje</option><option value="historico">Realizadas e canceladas</option></select>
<div style="margin-top:12px">${l.map(v => { const cab = v.data !== ult ? `<h2 style="margin:14px 0 6px">${new Date(v.data + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long' })}, ${data(v.data)}</h2>` : ''; ult = v.data;
      const atras = v.status === 'agendada' && v.data < h, end = v.endereco || cm[v.clienteId]?.endereco || '';
      return `${cab}<div class="card" style="margin-bottom:8px;padding:0 14px"><div class="linha" data-id="${v.id}" role="button" tabindex="0" style="cursor:pointer"><span>${esc(v.hora || '--:--')} · ${esc(cm[v.clienteId]?.nome || '?')}<small>${esc(end.split('\n')[0])}${v.obs ? ' · ' + esc(v.obs) : ''}</small></span><b>${atras ? 'Atrasada' : ST[v.status]}</b></div></div>`; }).join('')
      || '<div class="card vazio">Nenhuma visita aqui.</div>'}</div>`;
    el.querySelector('#vis').value = vis;
    el.querySelector('#vis').onchange = e => { vis = e.target.value; tela(el); };
    el.querySelector('[data-n]').onclick = async () => { if (await nova()) App.ir(); };
    el.onclick = async e => {
      const row = e.target.closest('[data-id]'); if (!row) return;
      const v = vs.find(x => x.id == row.dataset.id), c = cm[v.clienteId] || {}, end = v.endereco || c.endereco || '';
      const f = await Cad.ficha(`${data(v.data)} ${v.hora || ''}`, `<p><b>${esc(c.nome || '')}</b>${c.telefone ? ' · ' + esc(c.telefone) : ''}</p>${end ? `<p>${esc(end).replace(/\n/g, '<br>')}</p>` : ''}${v.obs ? `<p>${esc(v.obs)}</p>` : ''}<p class="dica">${ST[v.status]}</p>` +
        (end ? `<a class="btn" target="_blank" rel="noopener" href="${esc(Cad.mapa(end))}">Abrir no mapa</a>` : '') + (c.telefone ? `<a class="btn sec" target="_blank" rel="noopener" href="${Cad.zap(c.telefone)}">Chamar no WhatsApp</a>` : ''),
        [...(v.status === 'agendada' ? [['realizada', 'Marcar como realizada', 'sec'], ['cancelada', 'Cancelar visita', 'sec']] : [['agendada', 'Reagendar (voltar para agendada)', 'sec']]), ['editar', 'Editar', 'sec'], ['excluir', 'Excluir', 'perigo']]);
      if (ST[f]) { v.status = f; await DB.salvar('visitas', v); }
      else if (f === 'editar') await nova({}, v);
      else if (f === 'excluir' && await confirmar('Excluir esta visita?', 'Excluir', true)) await DB.excluir('visitas', v.id);
      else return;
      App.ir();
    };
  }

  App.provedoresLembrete.push(async () => {
    const h = hoje(), am = Orc.addDias(h, 1), cm = Object.fromEntries((await DB.todos('clientes')).map(c => [c.id, c.nome]));
    return (await DB.todos('visitas')).filter(v => v.status === 'agendada' && (v.data <= am)).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora))
      .map(v => ({ texto: `${v.data < h ? 'Visita atrasada' : v.data === h ? 'Visita hoje' : 'Visita amanhã'} ${v.hora || ''} — ${cm[v.clienteId] || ''}${v.data < h ? ' (' + data(v.data) + ')' : ''}`, href: '#/agenda', acao: 'Abrir agenda' }));
  });
  App.rota('agenda', { titulo: 'Agenda', render: tela });
  return { nova };
})();
