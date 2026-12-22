// Camada simples sobre o IndexedDB. Todas as telas usam apenas DB.*
const DB = (() => {
  const ESTRUTURA = {
    configuracoes: { keyPath: 'chave' },
    contadores: { keyPath: 'chave' },
    clientes: {}, executores: {}, tiposServico: {}, materiais: {}, sitesPesquisa: {},
    cotacoes: { idx: ['materialId'] },
    orcamentos: { idx: ['clienteId', 'status'] },
    orcamentoAtividades: { idx: ['orcamentoId'] },
    orcamentoMateriais: { idx: ['orcamentoId'] },
    modelosOrcamento: {},
    servicos: { idx: ['clienteId', 'status'] },
    atividades: { idx: ['servicoId'] },
    visitas: { idx: ['data'] },
    recebimentos: { idx: ['servicoId', 'orcamentoId'] },
    pagamentos: { idx: ['servicoId', 'executorId'] },
    lembretes: { idx: ['status'] },
    despesas: { idx: ['data', 'servicoId'] },
    fornecedores: {},
    compras: { idx: ['fornecedorId', 'servicoId'] }
  };
  const PADROES = {
    tema: 'auto', paleta: 'azul-cristal', percTerceiro: 30, basePerc: 'servico', validadeDias: 30, avisoBackupDias: 15,
    garantiaDias: 90, ultimoBackup: null, mostrarTelOS: false,
    empresaNome: '', empresaTel: '', empresaRodape: '', empresaLogo: ''
  };
  const SITES = [
    ['Google Shopping', 'https://www.google.com/search?tbm=shop&q={termo}'],
    ['Mercado Livre', 'https://www.mercadolivre.com.br/jm/search?as_word={termo}'],
    ['Leroy Merlin', 'https://www.leroymerlin.com.br/search?term={termo}'],
    ['Telhanorte', 'https://www.telhanorte.com.br/{termo}?_q={termo}&map=ft']
  ];
  let _db;
  function abrir() {
    if (_db) return _db;
    return _db = new Promise((ok, erro) => {
      const r = indexedDB.open('marcenaria', VERSAO_BANCO);
      r.onupgradeneeded = e => {
        const db = r.result;
        for (const [nome, d] of Object.entries(ESTRUTURA)) {
          const os = db.objectStoreNames.contains(nome) ? e.target.transaction.objectStore(nome)
            : db.createObjectStore(nome, d.keyPath ? { keyPath: d.keyPath } : { keyPath: 'id', autoIncrement: true });
          (d.idx || []).forEach(i => { if (!os.indexNames.contains(i)) os.createIndex(i, i); });
        }
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => erro(r.error);
    });
  }
  const req = (s, modo, fn) => abrir().then(db => new Promise((ok, erro) => {
    const q = fn(db.transaction(s, modo).objectStore(s));
    q.onsuccess = () => ok(q.result); q.onerror = () => erro(q.error);
  }));
  const fim = t => new Promise((ok, erro) => { t.oncomplete = ok; t.onerror = t.onabort = () => erro(t.error); });

  // Tipos de serviço que entraram depois da primeira versão: incluídos uma única vez em bancos já existentes
  // (se o usuário excluir depois, não voltam).
  const TIPOS_NOVOS = ['Medição'];
  async function incluirTiposNovos() {
    const feitos = (await obter('configuracoes', 'tiposIncluidos'))?.valor || [];
    const faltam = TIPOS_NOVOS.filter(n => !feitos.includes(n));
    if (!faltam.length) return;
    const existentes = (await req('tiposServico', 'readonly', os => os.getAll())).map(t => (t.nome || '').trim().toLowerCase());
    const db = await abrir(), t = db.transaction(['configuracoes', 'tiposServico'], 'readwrite');
    faltam.filter(n => !existentes.includes(n.toLowerCase())).forEach(nome => t.objectStore('tiposServico').put({ nome }));
    t.objectStore('configuracoes').put({ chave: 'tiposIncluidos', valor: [...feitos, ...faltam] });
    await fim(t);
  }
  async function semear() {
    if (await obter('configuracoes', 'iniciado')) return incluirTiposNovos();
    const db = await abrir();
    const t = db.transaction(['configuracoes', 'executores', 'tiposServico', 'sitesPesquisa'], 'readwrite');
    for (const [k, v] of Object.entries(PADROES)) t.objectStore('configuracoes').put({ chave: k, valor: v });
    t.objectStore('configuracoes').put({ chave: 'iniciado', valor: true });
    t.objectStore('executores').put({ id: 1, nome: 'Eu (dono)', tipo: 'dono', ativo: true, fixo: true });
    ['Medição', 'Fabricação', 'Montagem', 'Manutenção'].forEach(nome => t.objectStore('tiposServico').put({ nome }));
    t.objectStore('configuracoes').put({ chave: 'tiposIncluidos', valor: TIPOS_NOVOS });
    SITES.forEach(([nome, url]) => t.objectStore('sitesPesquisa').put({ nome, url, ativo: true }));
    await fim(t);
  }
  async function exportarTudo() {
    const db = await abrir(), nomes = Object.keys(ESTRUTURA), t = db.transaction(nomes, 'readonly'), out = {};
    await Promise.all(nomes.map(n => new Promise((ok, erro) => {
      const q = t.objectStore(n).getAll(); q.onsuccess = () => { out[n] = q.result; ok(); }; q.onerror = () => erro(q.error);
    })));
    return out;
  }
  async function importarTudo(dados) {
    const db = await abrir(), nomes = Object.keys(ESTRUTURA), t = db.transaction(nomes, 'readwrite');
    nomes.forEach(n => { const os = t.objectStore(n); os.clear(); (dados[n] || []).forEach(x => os.put(x)); });
    await fim(t);
  }
  const obter = (s, k) => req(s, 'readonly', os => os.get(k));
  return {
    abrir, semear, exportarTudo, importarTudo, obter, PADROES,
    todos: s => req(s, 'readonly', os => os.getAll()),
    salvar: (s, obj) => req(s, 'readwrite', os => os.put(obj)),   // devolve a chave (id)
    excluir: (s, k) => req(s, 'readwrite', os => os.delete(k)),
    limpar: s => req(s, 'readwrite', os => os.clear()),
    porIndice: (s, idx, v) => req(s, 'readonly', os => os.index(idx).getAll(v))
  };
})();
