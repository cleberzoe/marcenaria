// Etapa 3: cadastros (clientes, executores, materiais + cotações, tipos de serviço).
const Cad = (() => {
  const { esc, moeda, data, toast, confirmar, formulario, dialogo, hoje } = App;
  const UNIDADES = ['un', 'm', 'm²', 'm³', 'chapa', 'barra', 'kg', 'L', 'cx', 'pç'];
  const unidades = () => App.cfg.unidades || UNIDADES;
  const digitos = s => String(s || '').replace(/\D/g, '');
  const zap = t => { let d = digitos(t); if (d.length <= 11) d = '55' + d; return 'https://wa.me/' + d; };
  const mapa = e => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(e);
  // localização do cliente: link do Google Maps colado (só http/https) ou coordenadas/texto; senão, o endereço
  const linkMaps = t => { t = String(t || '').trim(); return !t ? '' : /^https?:\/\//i.test(t) ? t : mapa(t); };
  const mapaCliente = c => c && c.maps ? linkMaps(c.maps) : c && c.endereco ? mapa(c.endereco) : '';
  const L = (r, v) => v ? `<div class="linha"><span><small>${r}</small>${esc(v)}</span></div>` : '';
  const porNome = (a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR');
  const emUso = async checks => { for (const [s, campo, id] of checks) if ((await DB.todos(s)).some(x => x[campo] == id)) return true; return false; };

  // Janela de detalhes. botoes: [[valor, texto, classe]]. Devolve o valor do botão tocado ('' = fechou).
  function ficha(titulo, corpo, botoes = []) {
    return new Promise(res => {
      const d = dialogo(`<form method="dialog"><h2>${esc(titulo)}</h2>${corpo}${botoes.map(([v, t, c]) => `<button value="${v}" class="btn ${c ?? ''}">${esc(t)}</button>`).join('')}<button value="" class="btn sec">Fechar</button></form>`);
      d.onclose = () => res(d.returnValue);
    });
  }

  // Ficha com fotos: mostra as fotos de obj.fotos com "+ Adicionar fotos" e remover; salva com salvar(obj).
  // Devolve o botão tocado, ou 'fotos' se fechou depois de mudar as fotos (para quem chamou atualizar a tela).
  async function fichaComFotos(titulo, corpo, obj, botoes, salvar, rotulo = 'Fotos do local') {
    let mudou = false;
    for (;;) {
      const n = (obj.fotos || []).length;
      const v = await ficha(titulo, corpo + `<h3 style="margin:12px 0 0">${esc(rotulo)}${n ? ` (${n})` : ''}</h3>${App.galeria(obj.fotos, true) || '<p class="dica">Nenhuma foto ainda.</p>'}<button value="addFoto" class="btn sec">📷 Adicionar fotos</button>`, botoes);
      if (v === 'addFoto') { const l = await App.escolherFotos(); if (l.length) { obj.fotos = [...(obj.fotos || []), ...l]; await salvar(obj); mudou = true; toast(l.length + ' foto(s) adicionada(s).'); } continue; }
      if (v.startsWith('fdel:')) { if (await confirmar('Remover esta foto?', 'Remover', true)) { obj.fotos.splice(+v.slice(5), 1); await salvar(obj); mudou = true; } continue; }
      return v || (mudou ? 'fotos' : '');
    }
  }
  const miniFotos = f => (f || []).length ? `<span class="mini-fotos">${f.slice(0, 4).map(x => `<img src="${x}" alt="">`).join('')}${f.length > 4 ? `<small>+${f.length - 4}</small>` : ''}</span>` : '';

  // Lista com busca + ficha + novo/editar/excluir, para qualquer cadastro simples.
  function crud(d) {
    return async el => {
      const itens = (await DB.todos(d.store)).filter(d.filtro || (() => true)).sort(d.ordem || porNome);
      el.innerHTML = `<button class="btn" data-n>${d.novo}</button>${d.busca ? '<input type="search" placeholder="Buscar…" data-q style="margin-top:12px">' : ''}<div class="card" id="lst" style="margin-top:12px"></div>${d.rodape ? `<button class="btn sec" data-r>${d.rodape[0]}</button>` : ''}`;
      const pinta = () => {
        const q = (el.querySelector('[data-q]')?.value || '').toLowerCase();
        const l = itens.filter(i => !q || d.busca(i).toLowerCase().includes(q));
        el.querySelector('#lst').innerHTML = l.length ? l.map(i => { const [p, s, r] = d.linha(i);
          return `<div class="linha" data-id="${i.id}" role="button" tabindex="0" style="cursor:pointer"><span>${esc(p)}${s ? `<small>${esc(s)}</small>` : ''}</span><span>${esc(r || '›')}</span></div>`; }).join('')
          : `<div class="vazio">${itens.length ? 'Nada encontrado.' : d.vazio}</div>`;
      };
      pinta();
      const editar = async item => {
        const campos = typeof d.campos === 'function' ? d.campos(item) : d.campos;
        const r = await formulario(item ? `Editar: ${item.nome}` : d.novo, campos, item || {});
        if (!r) return;
        const o = { ...(item || {}), ...r }; d.preparar?.(o);
        await DB.salvar(d.store, o); toast('Salvo.');
      };
      const abrir = async id => {
        let item = itens.find(i => i.id == id);
        if (d.fixo?.(item)) return toast(d.fixo(item));
        for (;;) {
          item = await DB.obter(d.store, item.id);
          const botoes = [...(d.extras?.(item) || []), ['editar', 'Editar', 'sec'], ['excluir', 'Excluir', 'perigo']];
          const v = await ficha(item.nome, (await d.corpo?.(item)) || '', botoes);
          if (!v) break;
          if (v === 'editar') { await editar(item); break; }
          if (v === 'excluir') {
            const m = await d.bloqueio?.(item); if (m) { toast(m); continue; }
            if (await confirmar(`Excluir “${item.nome}”?`, 'Excluir', true)) { await d.aoExcluir?.(item); await DB.excluir(d.store, item.id); toast('Excluído.'); }
            break;
          }
          if (await d.acao(v, item) === 'sair') return;
        }
        App.ir();
      };
      el.oninput = pinta;
      el.onkeydown = e => { if (e.key === 'Enter' && e.target.dataset?.id) e.target.click(); };
      el.onclick = async e => {
        if (e.target.closest('[data-n]')) { await editar(null); App.ir(); }
        else if (e.target.closest('[data-r]')) { await d.rodape[1](); App.ir(); }
        else { const row = e.target.closest('[data-id]'); if (row) abrir(row.dataset.id); }
      };
    };
  }

  // ---- cotações de preço (usadas também nos orçamentos, Etapa 4)
  async function recalcular(mid) {
    const cs = (await DB.porIndice('cotacoes', 'materialId', mid)).sort((a, b) => (b.data || '').localeCompare(a.data || '') || b.id - a.id);
    const m = await DB.obter('materiais', mid); if (!m) return;
    if (cs[0]) m.ultimoPreco = cs[0].preco; m.ultimaCotacao = cs[0]?.data || null;
    await DB.salvar('materiais', m);
  }
  async function novaCotacao(materialId) {
    const [sites, forns] = await Promise.all([DB.todos('sitesPesquisa'), DB.todos('fornecedores')]), outro = 'Loja física / outro';
    const r = await formulario('Registrar cotação', [
      { nome: 'data', rotulo: 'Data', tipo: 'date', padrao: hoje(), obrig: true },
      { nome: 'site', rotulo: 'Onde foi encontrado', tipo: 'select', opcoes: [...forns.filter(f => f.ativo !== false).sort(porNome).map(f => ['f:' + f.id, 'Fornecedor: ' + f.nome]), ...sites.map(s => [s.nome, s.nome]), [outro, outro]] },
      { nome: 'preco', rotulo: 'Preço unitário cotado (R$)', tipo: 'number', obrig: true },
      { nome: 'obs', rotulo: 'Observação' }]);
    if (!r) return null;
    if (r.site.startsWith('f:')) { const f = forns.find(x => x.id == r.site.slice(2)); r.fornecedorId = f?.id || null; r.site = f?.nome || outro; }
    await DB.salvar('cotacoes', { materialId, ...r }); await recalcular(materialId); toast('Cotação registrada.'); return r;
  }
  // Mostra um botão por site ativo; cada um abre a busca em nova aba (o preço é digitado depois, à mão).
  async function pesquisarPreco(termo) {
    const sites = (await DB.todos('sitesPesquisa')).filter(s => s.ativo);
    if (!sites.length) return toast('Cadastre um site em Configurações.');
    await ficha('Pesquisar: ' + termo, `<p class="dica">Abre em nova aba. Depois volte aqui e digite o preço encontrado.${navigator.onLine ? '' : ' Você está sem internet.'}</p>` +
      sites.map(s => `<a class="btn" target="_blank" rel="noopener" href="${esc(s.url.replace(/\{termo\}/g, encodeURIComponent(termo)))}">${esc(s.nome)}</a>`).join(''));
  }

  const CAMPO_MAPS = { nome: 'maps', rotulo: 'Localização no Google Maps (cole o link do Maps ou as coordenadas)' };

  // ---- definições de cada cadastro
  const clientes = crud({
    store: 'clientes', novo: 'Novo cliente', vazio: 'Nenhum cliente ainda. Toque em “Novo cliente” para começar.',
    busca: c => [c.nome, c.telefone, c.endereco].join(' '),
    linha: c => [c.nome, [c.telefone, (c.endereco || '').split('\n')[0]].filter(Boolean).join(' · ')],
    campos: [{ nome: 'nome', rotulo: 'Nome', obrig: true }, { nome: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel' },
      { nome: 'endereco', rotulo: 'Endereço', tipo: 'textarea' }, CAMPO_MAPS, { nome: 'documento', rotulo: 'CPF/CNPJ (opcional)' }, { nome: 'obs', rotulo: 'Observações', tipo: 'textarea' }],
    corpo: c => L('Telefone', c.telefone) + L('Endereço', c.endereco) + (c.maps ? L('Localização', '📍 salva no Google Maps') : '') + L('CPF/CNPJ', c.documento) + L('Observações', c.obs) +
      (c.telefone ? `<a class="btn" target="_blank" rel="noopener" href="${zap(c.telefone)}">Chamar no WhatsApp</a><a class="btn sec" href="tel:${digitos(c.telefone)}">Ligar</a>` : '') +
      (mapaCliente(c) ? `<a class="btn sec" target="_blank" rel="noopener" href="${esc(mapaCliente(c))}">${c.maps ? '📍 Abrir localização no Google Maps' : 'Abrir endereço no mapa'}</a>` : ''),
    extras: () => [['historico', 'Ver tudo do cliente', '']],
    acao: async (v, c) => { if (v === 'historico') { location.hash = '#/cliente?id=' + c.id; return 'sair'; } },
    bloqueio: async c => await emUso([['orcamentos', 'clienteId', c.id], ['servicos', 'clienteId', c.id], ['visitas', 'clienteId', c.id], ['modelosOrcamento', 'clienteId', c.id]])
      ? 'Este cliente já tem orçamentos, serviços ou visitas. Não dá para excluir.' : null
  });

  const TIPO = { dono: 'Dono (você)', auxiliar: 'Auxiliar', terceiro: 'Terceirizado' }, FORMA = { diaria: 'diária', hora: 'hora', atividade: 'atividade' };
  const wpp = t => t ? `<a class="btn" target="_blank" rel="noopener" href="${zap(t)}">Chamar no WhatsApp</a>` : '';
  const bloqueioExec = async e => await emUso([['atividades', 'executorId', e.id], ['orcamentoAtividades', 'executorId', e.id], ['pagamentos', 'executorId', e.id]])
    ? 'Já há serviços ou pagamentos com ele. Em vez de excluir, edite e desmarque “Ativo”.' : null;
  const camposTerc = [{ nome: 'nome', rotulo: 'Nome do terceirizado', obrig: true }, { nome: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel' }, { nome: 'especialidade', rotulo: 'Especialidade (ex.: pintura, elétrica)' },
    { nome: 'pix', rotulo: 'Chave Pix (opcional)' }, { nome: 'obs', rotulo: 'Observações', tipo: 'textarea' }, { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: true }];
  async function novoTerceirizado() { // usado também como atalho dentro da tela de serviço
    const r = await formulario('Novo terceirizado', camposTerc, {}); if (!r) return null;
    const o = { ...r, tipo: 'terceiro', formaPgto: null, valorPadrao: null }; o.id = await DB.salvar('executores', o); toast('Terceirizado cadastrado.'); return o;
  }
  const terceirizados = crud({
    store: 'executores', novo: 'Novo terceirizado', vazio: 'Nenhum terceirizado cadastrado. Cadastre aqui ou direto na tela do serviço.',
    filtro: e => e.tipo === 'terceiro', busca: e => [e.nome, e.telefone, e.especialidade].join(' '),
    linha: e => [e.nome, [e.especialidade, e.telefone].filter(Boolean).join(' · '), e.ativo ? '' : 'Inativo'], campos: camposTerc,
    preparar: o => { o.tipo = 'terceiro'; o.formaPgto = null; o.valorPadrao = null; },
    corpo: e => L('Especialidade', e.especialidade) + L('Telefone', e.telefone) + L('Chave Pix', e.pix) + L('Observações', e.obs) + (e.ativo ? '' : L('Situação', 'Inativo')) + wpp(e.telefone),
    bloqueio: bloqueioExec
  });
  const auxiliares = crud({
    store: 'executores', novo: 'Novo auxiliar', vazio: 'Nenhum auxiliar cadastrado.', filtro: e => e.tipo === 'dono' || e.tipo === 'auxiliar',
    ordem: (a, b) => (a.tipo === 'dono' ? -1 : b.tipo === 'dono' ? 1 : 0) || porNome(a, b),
    busca: e => e.nome + ' ' + (e.telefone || ''), fixo: e => e.tipo === 'dono' ? 'O dono é fixo e não pode ser alterado.' : null,
    linha: e => [e.nome, e.tipo === 'dono' ? TIPO.dono : `Auxiliar · por ${FORMA[e.formaPgto] || 'atividade'}${e.valorPadrao != null ? ' · ' + moeda(e.valorPadrao) : ''}`, e.ativo ? '' : 'Inativo'],
    campos: [{ nome: 'nome', rotulo: 'Nome', obrig: true }, { nome: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel' },
      { nome: 'formaPgto', rotulo: 'Forma de pagamento', tipo: 'select', opcoes: [['diaria', 'Diária'], ['hora', 'Hora'], ['atividade', 'Por atividade']], padrao: 'diaria' },
      { nome: 'valorPadrao', rotulo: 'Valor padrão (R$, opcional)', tipo: 'number' }, { nome: 'obs', rotulo: 'Observações', tipo: 'textarea' }, { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: true }],
    preparar: o => { o.tipo = 'auxiliar'; },
    corpo: e => L('Recebe por', FORMA[e.formaPgto]) + L('Valor padrão', e.valorPadrao != null ? moeda(e.valorPadrao) : '') + L('Telefone', e.telefone) + L('Observações', e.obs) + (e.ativo ? '' : L('Situação', 'Inativo')) + wpp(e.telefone),
    bloqueio: bloqueioExec
  });

  const materiais = crud({
    store: 'materiais', novo: 'Novo material', vazio: 'Nenhum material ainda. Toque em “Novo material”.',
    busca: m => m.nome,
    linha: m => [m.nome, m.unidade + (m.ultimaCotacao ? ' · cotado em ' + data(m.ultimaCotacao) : ''), m.ultimoPreco != null ? `${moeda(m.ultimoPreco)}/${m.unidade}` : ''],
    campos: m => [{ nome: 'nome', rotulo: 'Material', obrig: true },
      { nome: 'unidade', rotulo: 'Unidade', tipo: 'select', opcoes: [...new Set([...unidades(), m?.unidade].filter(Boolean))].map(u => [u, u]) },
      { nome: 'ultimoPreco', rotulo: 'Último preço (R$, opcional)', tipo: 'number' }],
    extras: () => [['pesquisar', 'Pesquisar preço', ''], ['cotacao', 'Registrar cotação', 'sec'], ['addFoto', '📷 Adicionar foto do material', 'sec']],
    corpo: async m => {
      const cs = (await DB.porIndice('cotacoes', 'materialId', m.id)).sort((a, b) => (b.data || '').localeCompare(a.data || '') || b.id - a.id);
      return (m.fotos?.length ? App.galeria(m.fotos, true) + '<p class="dica">Ao usar este material num pedido, as fotos vão junto e aparecem no orçamento do cliente.</p>' : '') + L('Unidade', m.unidade) + L('Último preço', m.ultimoPreco != null ? `${moeda(m.ultimoPreco)} por ${m.unidade}` : '') +
        `<h2 style="margin-top:14px">Histórico de cotações</h2>` + (cs.length ? cs.map(c => `<div class="linha"><span>${moeda(c.preco)}<small>${data(c.data)} · ${esc(c.site)}${c.obs ? ' · ' + esc(c.obs) : ''}</small></span><button value="delc:${c.id}" class="btn mini sec">Excluir</button></div>`).join('') : '<p class="dica">Nenhuma cotação registrada.</p>');
    },
    acao: async (v, m) => {
      if (v === 'pesquisar') await pesquisarPreco(m.nome);
      else if (v === 'cotacao') await novaCotacao(m.id);
      else if (v === 'addFoto') { const l = await App.escolherFotos(); if (l.length) { m.fotos = [...(m.fotos || []), ...l]; await DB.salvar('materiais', m); } }
      else if (v.startsWith('fdel:')) { if (await confirmar('Remover esta foto?', 'Remover', true)) { m.fotos.splice(+v.slice(5), 1); await DB.salvar('materiais', m); } }
      else if (v.startsWith('delc:') && await confirmar('Excluir esta cotação?', 'Excluir', true)) { await DB.excluir('cotacoes', +v.slice(5)); await recalcular(m.id); }
    },
    aoExcluir: async m => { for (const c of await DB.porIndice('cotacoes', 'materialId', m.id)) await DB.excluir('cotacoes', c.id); },
    rodape: ['Editar unidades de medida', async () => {
      const r = await formulario('Unidades de medida', [{ nome: 'u', rotulo: 'Separe por vírgula', tipo: 'textarea' }], { u: unidades().join(', ') });
      if (r) { const l = [...new Set(r.u.split(',').map(s => s.trim()).filter(Boolean))]; if (l.length) { await App.setCfg('unidades', l); toast('Unidades salvas.'); } }
    }]
  });

  const tipos = crud({
    store: 'tiposServico', novo: 'Novo tipo de serviço', vazio: 'Nenhum tipo cadastrado.', linha: t => [t.nome],
    campos: [{ nome: 'nome', rotulo: 'Nome do tipo', obrig: true }],
    bloqueio: async t => await emUso([['orcamentoAtividades', 'tipoServicoId', t.id], ['atividades', 'tipoServicoId', t.id]]) ? 'Este tipo já é usado em atividades. Não dá para excluir.' : null
  });

  // ---- tudo de um cliente: pedidos, serviços, visitas e pagamentos
  async function cliente(el) {
    const id = +new URLSearchParams(location.hash.split('?')[1] || '').get('id'), c = await DB.obter('clientes', id);
    if (!c) return el.innerHTML = '<div class="alerta">Cliente não encontrado.</div>';
    const [os, oats, omats, ss, vs, rs, exl] = await Promise.all(['orcamentos', 'orcamentoAtividades', 'orcamentoMateriais', 'servicos', 'visitas', 'recebimentos', 'executores'].map(s => DB.todos(s)));
    const ex = Object.fromEntries(exl.map(e => [e.id, e])), h = hoje(), soma = a => a.reduce((x, y) => x + y, 0);
    const meusO = os.filter(o => o.clienteId === id).sort((a, b) => b.numero.localeCompare(a.numero)), meusS = ss.filter(s => s.clienteId === id).sort((a, b) => b.id - a.id);
    const oIds = new Set(meusO.map(o => o.id)), sIds = new Set(meusS.map(s => s.id)), om = Object.fromEntries(meusO.map(o => [o.id, o])), sm = Object.fromEntries(meusS.map(s => [s.id, s]));
    const recs = rs.filter(r => oIds.has(r.orcamentoId) || sIds.has(r.servicoId)).sort((a, b) => (b.dataRecebida || b.vencimento || '').localeCompare(a.dataRecebida || a.vencimento || ''));
    const totO = o => Orc.calcular(o, oats.filter(a => a.orcamentoId === o.id), omats.filter(m => m.orcamentoId === o.id), ex).total;
    // valor contratado: pedidos aprovados/concluídos (pelo serviço gerado) + serviços avulsos
    const contratado = soma(meusS.filter(s => s.status !== 'cancelado').map(s => +s.valorTotal || 0)) + soma(meusO.filter(o => !o.servicoId && (o.status === 'aprovado' || o.status === 'concluido')).map(totO));
    const recebido = soma(recs.filter(r => r.status === 'recebido').map(r => +r.valor || 0)), previsto = soma(recs.filter(r => r.status === 'previsto').map(r => +r.valor || 0));
    const minhasV = vs.filter(v => v.clienteId === id), cm = { [id]: c };
    const vAg = minhasV.filter(v => v.status === 'agendada').sort(Agenda.asc), vRe = minhasV.filter(v => v.status === 'realizada').sort(Agenda.desc), vCa = minhasV.filter(v => v.status === 'cancelada').sort(Agenda.desc);
    const STS = { andamento: 'Em andamento', concluido: 'Concluído', cancelado: 'Cancelado' };
    const bloco = (t, l) => l.length ? `<h3 style="margin:10px 0 6px">${t}</h3>` + l.map(v => Agenda.linha(v, cm, h, true)).join('') : '';
    const L2 = (r, v, b) => `<div class="linha"><span>${r}</span>${b ? `<b>${v}</b>` : `<span>${v}</span>`}</div>`;
    let aba = new URLSearchParams(location.hash.split('?')[1] || '').get('aba') || 'pedidos';
    const ABAS = [['pedidos', 'Pedidos', meusO.length], ['servicos', 'Serviços', meusS.length], ['visitas', 'Visitas', minhasV.length], ['pagamentos', 'Pagamentos', recs.length]];
    const pinta = () => {
      const corpo = {
        pedidos: meusO.map(o => `<a class="linha ped s-${o.status}" href="#/orcamento?id=${o.id}"><span>${o.numero}<small>${esc(o.descricao || '')} · ${data(o.data)}</small><span class="etq st">${Orc.STATUS[o.status]}</span>${Orc.miniProg(o.status)}</span><b>${moeda(totO(o))}</b></a>`).join('') || '<p class="dica">Nenhum pedido.</p>',
        servicos: meusS.map(s => `<a class="linha" href="#/servico?id=${s.id}"><span>${esc(Srv.rotulo(s))} · ${s.orcamentoId ? 'Pedido' : 'Avulso'}<small>${esc(s.descricao || '')} · ${STS[s.status]} · início ${data(s.dataInicio)}${s.garantiaAte ? ' · garantia até ' + data(s.garantiaAte) : ''}</small></span><b>${moeda(s.valorTotal)}</b></a>`).join('') || '<p class="dica">Nenhum serviço.</p>',
        visitas: `<button class="btn" data-a="visita">+ Agendar visita</button>${bloco('Agendadas', vAg)}${bloco('Histórico: realizadas', vRe)}${bloco('Canceladas', vCa)}${minhasV.length ? '' : '<p class="dica">Nenhuma visita.</p>'}`,
        pagamentos: recs.map(r => { const o = om[r.orcamentoId] || (sm[r.servicoId] && om[sm[r.servicoId].orcamentoId]), s = sm[r.servicoId];
          return `<a class="linha" href="${s ? '#/fin-servico?id=' + s.id : '#/orcamento?id=' + r.orcamentoId}"><span>${moeda(r.valor)}<small>${r.status === 'recebido' ? 'Recebido em ' + data(r.dataRecebida) : 'Vence em ' + data(r.vencimento)} · ${esc(Fin.rotForma(r))} · ${o ? 'Pedido ' + o.numero : 'Avulso ' + esc(Srv.rotulo(s))}</small></span><b>${r.status === 'recebido' ? 'Recebido' : 'Previsto'}</b></a>`; }).join('') || '<p class="dica">Nenhum pagamento.</p>'
      }[aba];
      el.innerHTML = `<div class="card"><h2>${esc(c.nome)}</h2>${c.telefone ? `<p style="margin:0">${esc(c.telefone)}</p>` : ''}${c.endereco ? `<p class="dica">${esc(c.endereco).replace(/\n/g, '<br>')}</p>` : ''}
  <div class="acoes">${c.telefone ? `<a class="btn mini" target="_blank" rel="noopener" href="${zap(c.telefone)}">WhatsApp</a>` : ''}${mapaCliente(c) ? `<a class="btn mini sec" target="_blank" rel="noopener" href="${esc(mapaCliente(c))}">📍 ${c.maps ? 'Google Maps' : 'Mapa'}</a>` : ''}<button class="btn mini sec" data-a="editar">Editar</button></div>
  ${c.maps ? '' : '<p class="dica">Sem localização do Google Maps. Toque em Editar e cole o link, ou, estando no local, use o botão abaixo.</p>'}<button class="btn mini sec" style="margin-top:8px" data-a="gps">📍 Salvar minha localização atual como local do cliente</button></div>
<div class="card">${L2('Valor contratado', moeda(contratado))}${L2('Já recebido', moeda(recebido))}${previsto ? L2('Previsto (a receber)', moeda(previsto)) : ''}${L2('Saldo em aberto', moeda(Math.max(0, contratado - recebido)), 1)}</div>
<a class="btn" href="#/orcamento?cliente=${id}">+ Novo pedido para este cliente</a>
<div class="chips wrap" style="margin-top:12px">${ABAS.map(([k, t, n]) => `<button class="chip ${aba === k ? 'on' : ''}" data-aba="${k}">${t} <b>${n}</b></button>`).join('')}</div>
<div class="card" style="margin-top:12px">${corpo}</div>`;
    };
    pinta();
    el.onclick = async e => {
      const t = e.target, ab = t.closest('[data-aba]'), a = t.closest('[data-a]')?.dataset.a, vid = t.closest('[data-vid]');
      if (ab) { aba = ab.dataset.aba; try { history.replaceState(null, '', `#/cliente?id=${id}&aba=${aba}`); } catch (_) {} return pinta(); }
      if (vid) { if (await Agenda.abrir(+vid.dataset.vid)) App.ir(); return; }
      if (a === 'visita') { if (await Agenda.nova({ clienteId: id })) App.ir(); }
      else if (a === 'gps') {
        if (!navigator.geolocation) return toast('Este aparelho não informa a localização.');
        toast('Buscando sua localização…');
        navigator.geolocation.getCurrentPosition(async p => {
          const ll = p.coords.latitude.toFixed(6) + ',' + p.coords.longitude.toFixed(6);
          if (!await confirmar(`Salvar ${ll} (precisão de ${Math.round(p.coords.accuracy)} m) como localização de ${c.nome}?`, 'Salvar')) return;
          c.maps = 'https://www.google.com/maps/search/?api=1&query=' + ll; await DB.salvar('clientes', c); toast('Localização salva.'); App.ir();
        }, err => toast('Não foi possível obter a localização: ' + (err.code === 1 ? 'permissão negada.' : 'tente de novo.')), { enableHighAccuracy: true, timeout: 15000 });
      }
      else if (a === 'editar') {
        const r = await formulario('Editar: ' + c.nome, [{ nome: 'nome', rotulo: 'Nome', obrig: true }, { nome: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel' }, { nome: 'endereco', rotulo: 'Endereço', tipo: 'textarea' }, CAMPO_MAPS, { nome: 'documento', rotulo: 'CPF/CNPJ (opcional)' }, { nome: 'obs', rotulo: 'Observações', tipo: 'textarea' }], c);
        if (r) { await DB.salvar('clientes', { ...c, ...r }); toast('Salvo.'); App.ir(); }
      }
    };
  }

  App.rota('clientes', { titulo: 'Clientes', render: clientes });
  App.rota('cliente', { titulo: 'Cliente', nav: 'mais', voltar: 'clientes', render: cliente });
  App.rota('terceirizados', { titulo: 'Terceirizados', render: terceirizados });
  App.rota('auxiliares', { titulo: 'Auxiliares', render: auxiliares });
  App.rota('materiais', { titulo: 'Materiais e cotações', render: materiais });
  App.rota('tipos', { titulo: 'Tipos de serviço', render: tipos });
  return { mapaCliente, crud, ficha, fichaComFotos, miniFotos, novoTerceirizado, pesquisarPreco, novaCotacao, recalcular, unidades, zap, mapa };
})();
