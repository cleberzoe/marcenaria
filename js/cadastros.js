// Etapa 3: cadastros (clientes, executores, materiais + cotações, tipos de serviço).
const Cad = (() => {
  const { esc, moeda, data, toast, confirmar, formulario, dialogo, hoje } = App;
  const UNIDADES = ['un', 'm', 'm²', 'm³', 'chapa', 'barra', 'kg', 'L', 'cx', 'pç'];
  const unidades = () => App.cfg.unidades || UNIDADES;
  const digitos = s => String(s || '').replace(/\D/g, '');
  const zap = t => { let d = digitos(t); if (d.length <= 11) d = '55' + d; return 'https://wa.me/' + d; };
  const mapa = e => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(e);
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

  // Lista com busca + ficha + novo/editar/excluir, para qualquer cadastro simples.
  function crud(d) {
    return async el => {
      const itens = (await DB.todos(d.store)).sort(d.ordem || porNome);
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
          await d.acao(v, item);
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
    const sites = await DB.todos('sitesPesquisa'), outro = 'Loja física / outro';
    const r = await formulario('Registrar cotação', [
      { nome: 'data', rotulo: 'Data', tipo: 'date', padrao: hoje(), obrig: true },
      { nome: 'site', rotulo: 'Onde foi encontrado', tipo: 'select', opcoes: [...sites.map(s => [s.nome, s.nome]), [outro, outro]] },
      { nome: 'preco', rotulo: 'Preço unitário cotado (R$)', tipo: 'number', obrig: true },
      { nome: 'obs', rotulo: 'Observação' }]);
    if (!r) return null;
    await DB.salvar('cotacoes', { materialId, ...r }); await recalcular(materialId); toast('Cotação registrada.'); return r;
  }
  // Mostra um botão por site ativo; cada um abre a busca em nova aba (o preço é digitado depois, à mão).
  async function pesquisarPreco(termo) {
    const sites = (await DB.todos('sitesPesquisa')).filter(s => s.ativo);
    if (!sites.length) return toast('Cadastre um site em Configurações.');
    await ficha('Pesquisar: ' + termo, `<p class="dica">Abre em nova aba. Depois volte aqui e digite o preço encontrado.${navigator.onLine ? '' : ' Você está sem internet.'}</p>` +
      sites.map(s => `<a class="btn" target="_blank" rel="noopener" href="${esc(s.url.replace(/\{termo\}/g, encodeURIComponent(termo)))}">${esc(s.nome)}</a>`).join(''));
  }

  // ---- definições de cada cadastro
  const clientes = crud({
    store: 'clientes', novo: 'Novo cliente', vazio: 'Nenhum cliente ainda. Toque em “Novo cliente” para começar.',
    busca: c => [c.nome, c.telefone, c.endereco].join(' '),
    linha: c => [c.nome, [c.telefone, (c.endereco || '').split('\n')[0]].filter(Boolean).join(' · ')],
    campos: [{ nome: 'nome', rotulo: 'Nome', obrig: true }, { nome: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel' },
      { nome: 'endereco', rotulo: 'Endereço', tipo: 'textarea' }, { nome: 'documento', rotulo: 'CPF/CNPJ (opcional)' }, { nome: 'obs', rotulo: 'Observações', tipo: 'textarea' }],
    corpo: c => L('Telefone', c.telefone) + L('Endereço', c.endereco) + L('CPF/CNPJ', c.documento) + L('Observações', c.obs) +
      (c.telefone ? `<a class="btn" target="_blank" rel="noopener" href="${zap(c.telefone)}">Chamar no WhatsApp</a><a class="btn sec" href="tel:${digitos(c.telefone)}">Ligar</a>` : '') +
      (c.endereco ? `<a class="btn sec" target="_blank" rel="noopener" href="${esc(mapa(c.endereco))}">Abrir endereço no mapa</a>` : ''),
    bloqueio: async c => await emUso([['orcamentos', 'clienteId', c.id], ['servicos', 'clienteId', c.id], ['visitas', 'clienteId', c.id], ['modelosOrcamento', 'clienteId', c.id]])
      ? 'Este cliente já tem orçamentos, serviços ou visitas. Não dá para excluir.' : null
  });

  const TIPO = { dono: 'Dono (você)', auxiliar: 'Auxiliar', terceiro: 'Terceiro' }, FORMA = { diaria: 'diária', hora: 'hora', atividade: 'atividade' };
  const executores = crud({
    store: 'executores', novo: 'Novo auxiliar ou terceiro', vazio: 'Nenhum auxiliar ou terceiro cadastrado.',
    ordem: (a, b) => (['dono', 'auxiliar', 'terceiro'].indexOf(a.tipo) - ['dono', 'auxiliar', 'terceiro'].indexOf(b.tipo)) || porNome(a, b),
    busca: e => e.nome + ' ' + (e.telefone || ''), fixo: e => e.tipo === 'dono' ? 'O dono é fixo e não pode ser alterado.' : null,
    linha: e => [e.nome, TIPO[e.tipo] + (e.tipo === 'auxiliar' ? ` · por ${FORMA[e.formaPgto] || 'atividade'}${e.valorPadrao != null ? ' · ' + moeda(e.valorPadrao) : ''}` : ''), e.ativo ? '' : 'Inativo'],
    campos: [{ nome: 'nome', rotulo: 'Nome', obrig: true }, { nome: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'tel' },
      { nome: 'tipo', rotulo: 'Tipo', tipo: 'select', opcoes: [['auxiliar', 'Auxiliar'], ['terceiro', 'Terceiro']], padrao: 'auxiliar' },
      { nome: 'formaPgto', rotulo: 'Forma de pagamento (só para auxiliar)', tipo: 'select', opcoes: [['diaria', 'Diária'], ['hora', 'Hora'], ['atividade', 'Por atividade']], padrao: 'diaria' },
      { nome: 'valorPadrao', rotulo: 'Valor padrão do auxiliar (R$, opcional)', tipo: 'number' },
      { nome: 'obs', rotulo: 'Observações', tipo: 'textarea' }, { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: true }],
    preparar: o => { if (o.tipo === 'terceiro') { o.formaPgto = null; o.valorPadrao = null; } },
    corpo: e => L('Tipo', TIPO[e.tipo]) + (e.tipo === 'auxiliar' ? L('Recebe por', FORMA[e.formaPgto]) + L('Valor padrão', e.valorPadrao != null ? moeda(e.valorPadrao) : '') : '') + L('Telefone', e.telefone) + L('Observações', e.obs) + (e.ativo ? '' : L('Situação', 'Inativo')) +
      (e.telefone ? `<a class="btn" target="_blank" rel="noopener" href="${zap(e.telefone)}">Chamar no WhatsApp</a>` : ''),
    bloqueio: async e => await emUso([['atividades', 'executorId', e.id], ['orcamentoAtividades', 'executorId', e.id], ['pagamentos', 'executorId', e.id]])
      ? 'Já há atividades ou pagamentos com ele. Em vez de excluir, edite e desmarque “Ativo”.' : null
  });

  const materiais = crud({
    store: 'materiais', novo: 'Novo material', vazio: 'Nenhum material ainda. Toque em “Novo material”.',
    busca: m => m.nome,
    linha: m => [m.nome, m.unidade + (m.ultimaCotacao ? ' · cotado em ' + data(m.ultimaCotacao) : ''), m.ultimoPreco != null ? `${moeda(m.ultimoPreco)}/${m.unidade}` : ''],
    campos: m => [{ nome: 'nome', rotulo: 'Material', obrig: true },
      { nome: 'unidade', rotulo: 'Unidade', tipo: 'select', opcoes: [...new Set([...unidades(), m?.unidade].filter(Boolean))].map(u => [u, u]) },
      { nome: 'ultimoPreco', rotulo: 'Último preço (R$, opcional)', tipo: 'number' }],
    extras: () => [['pesquisar', 'Pesquisar preço', ''], ['cotacao', 'Registrar cotação', 'sec']],
    corpo: async m => {
      const cs = (await DB.porIndice('cotacoes', 'materialId', m.id)).sort((a, b) => (b.data || '').localeCompare(a.data || '') || b.id - a.id);
      return L('Unidade', m.unidade) + L('Último preço', m.ultimoPreco != null ? `${moeda(m.ultimoPreco)} por ${m.unidade}` : '') +
        `<h2 style="margin-top:14px">Histórico de cotações</h2>` + (cs.length ? cs.map(c => `<div class="linha"><span>${moeda(c.preco)}<small>${data(c.data)} · ${esc(c.site)}${c.obs ? ' · ' + esc(c.obs) : ''}</small></span><button value="delc:${c.id}" class="btn mini sec">Excluir</button></div>`).join('') : '<p class="dica">Nenhuma cotação registrada.</p>');
    },
    acao: async (v, m) => {
      if (v === 'pesquisar') await pesquisarPreco(m.nome);
      else if (v === 'cotacao') await novaCotacao(m.id);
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

  App.rota('clientes', { titulo: 'Clientes', render: clientes });
  App.rota('executores', { titulo: 'Auxiliares e terceiros', render: executores });
  App.rota('materiais', { titulo: 'Materiais e cotações', render: materiais });
  App.rota('tipos', { titulo: 'Tipos de serviço', render: tipos });
  return { ficha, pesquisarPreco, novaCotacao, recalcular, unidades, zap, mapa };
})();
