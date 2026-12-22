// Tela de Configurações: versão, backup, aparência, parâmetros, empresa e sites de pesquisa.
(() => {
  const { esc, dataHora, diasDesde, toast, confirmar, formulario } = App;

  async function gerarBackup() {
    await App.setCfg('ultimoBackup', new Date().toISOString()); // já vai dentro do arquivo
    const obj = { app: 'marcenaria', versaoApp: VERSAO_APP, versaoBanco: VERSAO_BANCO, geradoEm: new Date().toISOString(), dados: await DB.exportarTudo() };
    return { blob: new Blob([JSON.stringify(obj)], { type: 'application/json' }), nome: `backup-marcenaria-${App.hoje()}.json` };
  }
  async function baixar() {
    const { blob, nome } = await gerarBackup(), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nome; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Backup salvo na pasta Downloads.'); App.ir();
  }
  async function compartilhar() {
    const { blob, nome } = await gerarBackup(), f = new File([blob], nome, { type: 'application/json' });
    try {
      if (!navigator.canShare?.({ files: [f] })) throw 0;
      await navigator.share({ files: [f], title: nome }); toast('Backup enviado.'); App.ir();
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; a.click();
      toast('Compartilhar não disponível. O arquivo foi salvo em Downloads.'); App.ir();
    }
  }
  async function importar(file) {
    let obj; try { obj = JSON.parse(await file.text()); } catch (_) { return toast('Arquivo inválido: não é um backup.'); }
    if (obj.app !== 'marcenaria' || !obj.dados) return toast('Este arquivo não é um backup deste sistema.');
    if (obj.versaoBanco > VERSAO_BANCO) return toast('Backup de uma versão mais nova. Atualize o sistema antes.');
    if (!await confirmar(`Importar o backup gerado em ${dataHora(obj.geradoEm)}? TODOS os dados atuais serão substituídos.`, 'Substituir tudo', true)) return;
    await DB.importarTudo(obj.dados); await App.carregarCfg(); App.aplicarTema();
    toast('Backup importado.'); setTimeout(() => location.reload(), 900);
  }
  function reduzirLogo(file) {
    return new Promise((ok, erro) => {
      const img = new Image(); img.onload = () => {
        const e = Math.min(1, 360 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * e); c.height = Math.round(img.height * e);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); ok(c.toDataURL('image/png'));
      }; img.onerror = erro; img.src = URL.createObjectURL(file);
    });
  }
  const camposSite = [{ nome: 'nome', rotulo: 'Nome do site', obrig: true }, { nome: 'url', rotulo: 'Endereço de busca (use {termo} onde vai o item)', obrig: true }, { nome: 'ativo', rotulo: 'Usar este site', tipo: 'checkbox' }];

  App.rota('config', {
    titulo: 'Configurações',
    render: async el => {
      const c = App.cfg, sites = await DB.todos('sitesPesquisa'), dias = diasDesde(c.ultimoBackup);
      const persist = navigator.storage?.persisted ? await navigator.storage.persisted() : false;
      const atrasado = dias > c.avisoBackupDias;
      const inp = (r, k, t = 'text', ex = '') => `<label class="campo"><span>${r}</span><input data-cfg="${k}" data-t="${t}" type="${t}" ${t === 'number' ? 'step="any" inputmode="decimal"' : ''} value="${esc(c[k] ?? '')}" ${ex}></label>`;
      const sel = (r, k, ops) => `<label class="campo"><span>${r}</span><select data-cfg="${k}" data-t="text">${ops.map(o => `<option value="${o[0]}" ${c[k] === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label>`;
      el.innerHTML = `
<details class="card" open><summary>${App.icone('backup')}Backup</summary>
  <div class="${atrasado ? 'alerta' : 'dica'}">Último backup: ${c.ultimoBackup ? dataHora(c.ultimoBackup) + ` (há ${dias} ${dias === 1 ? 'dia' : 'dias'})` : 'nunca feito'}${atrasado ? ' — backup desatualizado!' : ''}</div>
  <button class="btn" data-a="baixar">Salvar backup no celular</button>
  <button class="btn sec" data-a="compartilhar">Enviar backup (Drive, WhatsApp…)</button>
  <button class="btn sec" data-a="importar">Restaurar de um arquivo</button>
  <input type="file" id="arqBackup" accept=".json,application/json" hidden>
  ${inp('Avisar quando o backup passar de (dias)', 'avisoBackupDias', 'number', 'min="1"')}
  <p class="dica"><b>Como fazer:</b></p>
  <ol class="passos"><li>Toque em “Salvar backup no celular”. O arquivo .json vai para Downloads.</li><li>Copie esse arquivo para um lugar seguro: Google Drive, e-mail ou computador.</li><li>Para restaurar (celular novo ou dados perdidos): abra o sistema, toque em “Restaurar de um arquivo” e escolha o .json.</li></ol>
  <p class="dica">Restaurar substitui todos os dados atuais. Faça backup com frequência: se o Chrome for desinstalado ou os dados do site forem apagados, só o backup recupera tudo.</p>
</details>
<details class="card"><summary>${App.icone('aparencia')}Aparência</summary>
  <label class="chk"><input type="checkbox" data-a="temaAuto"${(c.tema || 'auto') === 'auto' ? ' checked' : ''}> Alternar entre claro e escuro junto com o celular</label>
  <fieldset class="paletas"><legend>Cores do sistema</legend>${App.PALETAS.map(([v, t]) => ['claro', 'escuro'].map(m => `<label><input type="radio" name="cores" value="${v} ${m}"${App.paleta() === v && document.documentElement.dataset.tema === m ? ' checked' : ''}><span><span class="am" data-paleta="${v}" data-tema="${m}" aria-hidden="true"><i></i><i></i><i></i></span><b>${t}<small>${m === 'claro' ? 'Claro' : 'Escuro'}</small></b></span></label>`).join('')).join('')}</fieldset>
  <p class="dica">Escolher uma opção de cor mantém esse tom, claro ou escuro, o dia todo. Para acompanhar o celular, marque a caixa acima.</p>
</details>
<details class="card"><summary>${App.icone('pedidos')}Pedidos e terceirização</summary>
  ${inp('Percentual padrão de terceirização (%)', 'percTerceiro', 'number', 'min="0" max="100"')}
  ${sel('O percentual incide sobre', 'basePerc', [['servico', 'Somente o serviço (mão de obra)'], ['servicoMaterial', 'Serviço + materiais']])}
  ${inp('Validade do orçamento (dias)', 'validadeDias', 'number', 'min="1"')}
  ${inp('Garantia padrão (dias, contada da conclusão)', 'garantiaDias', 'number', 'min="0"')}
  <label class="chk"><input type="checkbox" data-cfg="mostrarTelOS" data-t="bool" ${c.mostrarTelOS ? 'checked' : ''}> Mostrar telefone do cliente na ordem de serviço do terceiro</label>
</details>
<details class="card"><summary>${App.icone('empresa')}Dados da empresa</summary>
  ${inp('Nome', 'empresaNome')}${inp('Telefone', 'empresaTel', 'tel')}
  <label class="campo"><span>Rodapé do orçamento</span><textarea data-cfg="empresaRodape" data-t="text" rows="3">${esc(c.empresaRodape)}</textarea></label>
  ${c.empresaLogo ? `<img class="logo" src="${c.empresaLogo}" alt="Logotipo">` : ''}
  <button class="btn sec" data-a="logo">${c.empresaLogo ? 'Trocar logotipo' : 'Escolher logotipo'}</button>
  ${c.empresaLogo ? '<button class="btn sec" data-a="logoX">Remover logotipo</button>' : ''}
  <input type="file" id="arqLogo" accept="image/*" hidden>
</details>
<details class="card"><summary>${App.icone('busca')}Sites para pesquisar preços</summary>
  <p class="dica">Escreva {termo} no endereço, no lugar do nome do material.</p>
  ${sites.map(s => `<div class="linha"><span>${esc(s.nome)}${s.ativo ? '' : '<small>Desativado</small>'}</span><span><button class="btn mini sec" data-a="siteE" data-id="${s.id}">Editar</button></span></div>`).join('') || '<p class="dica">Nenhum site cadastrado.</p>'}
  <button class="btn sec" data-a="siteN">Adicionar site</button>
</details>
<details class="card"><summary>${App.icone('sistema')}Sistema</summary>
  <div class="linha"><span>Versão do sistema</span><b>${VERSAO_APP}</b></div>
  <div class="linha"><span>Versão do banco de dados</span><b>${VERSAO_BANCO}</b></div>
  <div class="linha"><span>Armazenamento protegido</span><b>${persist ? 'Sim' : 'Não'}</b></div>
  <p class="dica">Com internet, o sistema procura atualizações sozinho ao abrir.</p>
  <button class="btn sec" data-a="atualizar">Procurar atualização agora</button>
</details>`;

      el.onchange = async e => {
        const t = e.target; 
        // cores: cada opção é uma paleta + claro/escuro; a caixa "junto com o celular" volta o tema para automático
        const auto = el.querySelector('[data-a=temaAuto]');
        if (t.name === 'cores' || t === auto) {
          if (t === auto) await App.setCfg('tema', auto.checked ? 'auto' : document.documentElement.dataset.tema);
          else { const [p, m] = t.value.split(' '); await Promise.all([App.setCfg('paleta', p), App.setCfg('tema', m)]); auto.checked = false; }
          App.aplicarTema(); return toast('Salvo.');
        }
        if (!t.dataset.cfg || t.id === 'arqBackup' || t.id === 'arqLogo') return;
        let v = t.value;
        if (t.dataset.t === 'bool') v = t.checked;
        else if (t.dataset.t === 'number') { v = t.value === '' ? null : Number(t.value); if (t.dataset.cfg === 'percTerceiro' && v !== null) v = Math.min(100, Math.max(0, v)); }
        await App.setCfg(t.dataset.cfg, v);
        toast('Salvo.');
      };
      el.onclick = async e => {
        const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
        if (a === 'baixar') baixar(); else if (a === 'compartilhar') compartilhar();
        else if (a === 'importar') el.querySelector('#arqBackup').click();
        else if (a === 'logo') el.querySelector('#arqLogo').click();
        else if (a === 'logoX') { await App.setCfg('empresaLogo', ''); App.ir(); }
        else if (a === 'siteN' || a === 'siteE') {
          const atual = a === 'siteE' ? sites.find(s => s.id == b.dataset.id) : { ativo: true };
          const r = await formulario(a === 'siteE' ? 'Editar site' : 'Novo site', camposSite, atual); if (!r) return;
          if (!r.url.includes('{termo}')) return toast('O endereço precisa conter {termo}.');
          await DB.salvar('sitesPesquisa', { ...atual, ...r }); App.ir();
        }
        else if (a === 'atualizar') { const g = await navigator.serviceWorker?.getRegistration(); if (g) { await g.update().catch(() => {}); toast('Verificação feita. Se houver versão nova, ela será aplicada.'); } else toast('Não foi possível verificar agora.'); }
      };
      el.querySelector('#arqBackup').onchange = e => { if (e.target.files[0]) importar(e.target.files[0]); e.target.value = ''; };
      el.querySelector('#arqLogo').onchange = async e => {
        const f = e.target.files[0]; if (!f) return;
        try { await App.setCfg('empresaLogo', await reduzirLogo(f)); App.ir(); } catch (_) { toast('Não foi possível ler essa imagem.'); }
      };
    }
  });
})();
