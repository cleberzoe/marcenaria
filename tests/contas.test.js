const test = require('node:test');
const assert = require('node:assert/strict');
const { carregar } = require('./carregar');

// compara valores em reais até o centavo
const centavos = (real, esperado, msg) => assert.equal(Math.round(real * 100), Math.round(esperado * 100), msg);
const somaCent = a => a.reduce((s, x) => s + Math.round(x * 100), 0);

const EX = {
  1: { id: 1, tipo: 'dono', nome: 'Eu' },
  2: { id: 2, tipo: 'terceiro', nome: 'Terceirizado' },
  3: { id: 3, tipo: 'auxiliar', nome: 'Auxiliar' },
};

// ---------------- parcelas
test('parcelas: divide em partes iguais quando a conta fecha', () => {
  const { Orc } = carregar();
  assert.deepEqual([...Orc.parcelas(300, 3)], [100, 100, 100]);
});

test('parcelas: a última parcela absorve o arredondamento', () => {
  const { Orc } = carregar();
  assert.deepEqual([...Orc.parcelas(100, 3)], [33.33, 33.33, 33.34]);
  assert.deepEqual([...Orc.parcelas(10, 6)], [1.66, 1.66, 1.66, 1.66, 1.66, 1.7]);
});

test('parcelas: a soma sempre bate com o total', () => {
  const { Orc } = carregar();
  for (const total of [0.01, 1, 99.99, 1234.56, 10000.03]) {
    for (const n of [1, 2, 3, 7, 12, 60]) {
      assert.equal(somaCent(Orc.parcelas(total, n)), Math.round(total * 100), `total ${total} em ${n}x`);
    }
  }
});

test('parcelas: número de parcelas fica entre 1 e 60', () => {
  const { Orc } = carregar();
  assert.equal(Orc.parcelas(100, 0).length, 1);
  assert.equal(Orc.parcelas(100, -5).length, 1);
  assert.equal(Orc.parcelas(100, null).length, 1);
  assert.equal(Orc.parcelas(100, 2.9).length, 2);
  assert.equal(Orc.parcelas(100, 99).length, 60);
});

test('texto da forma de pagamento no crédito', () => {
  const { Orc, App } = carregar();
  assert.equal(Orc.pagTexto({ pagForma: '' }, 100), '');
  assert.equal(Orc.pagTexto({ pagForma: 'pix' }, 100), 'Pix');
  assert.equal(Orc.pagTexto({ pagForma: 'credito', pagParcelas: 3 }, 300), `Cartão de crédito em 3x de ${App.moeda(100)}, total no cartão ${App.moeda(300)}`);
  assert.equal(Orc.pagTexto({ pagForma: 'credito', pagParcelas: 3 }, 100), `Cartão de crédito em 3x de ${App.moeda(33.33)} (última de ${App.moeda(33.34)}), total no cartão ${App.moeda(100)}`);
  // total no cartão diferente (ex.: com juros) substitui o total do pedido
  assert.equal(Orc.pagTexto({ pagForma: 'credito', pagParcelas: 2, pagTotalCartao: 220 }, 200), `Cartão de crédito em 2x de ${App.moeda(110)}, total no cartão ${App.moeda(220)}`);
});

// ---------------- totais do pedido
test('total: mão de obra + materiais quando o marceneiro compra', () => {
  const { Orc } = carregar();
  const c = Orc.calcular({ fornecedor: 'marceneiro' }, [{ valor: 500, executorId: 1 }, { valor: 300, executorId: 1 }], [{ qtd: 2, preco: 50 }, { qtd: 3, preco: 10.5 }], EX);
  assert.equal(c.mo, 800);
  centavos(c.matTot, 131.5);
  centavos(c.mat, 131.5);
  centavos(c.total, 931.5);
});

test('total: materiais ficam fora quando o cliente compra', () => {
  const { Orc } = carregar();
  const c = Orc.calcular({ fornecedor: 'cliente' }, [{ valor: 500, executorId: 1 }], [{ qtd: 2, preco: 50 }], EX);
  assert.equal(c.matTot, 100);
  assert.equal(c.mat, 0);
  assert.equal(c.total, 500);
});

test('total: desconto e acréscimo em valor e em percentual', () => {
  const { Orc } = carregar();
  const ats = [{ valor: 1000, executorId: 1 }], mats = [{ qtd: 1, preco: 200 }];
  const t = o => Orc.calcular({ fornecedor: 'marceneiro', ...o }, ats, mats, EX).total;
  centavos(t({ ajusteSinal: -1, ajusteModo: 'valor', ajusteValor: 50 }), 1150);
  centavos(t({ ajusteSinal: 1, ajusteModo: 'valor', ajusteValor: 50 }), 1250);
  centavos(t({ ajusteSinal: -1, ajusteModo: 'pct', ajusteValor: 10 }), 1080);
  centavos(t({ ajusteSinal: 1, ajusteModo: 'pct', ajusteValor: 10 }), 1320);
  centavos(t({ ajusteSinal: -1, ajusteModo: 'valor', ajusteValor: null }), 1200);
});

test('total: pedido vazio dá zero', () => {
  const { Orc } = carregar();
  const c = Orc.calcular({ fornecedor: 'marceneiro' }, [], [], EX);
  assert.equal(c.total, 0);
  assert.equal(c.repTotal, 0);
});

// ---------------- repasses do pedido
test('repasse: dono não recebe repasse', () => {
  const { Orc } = carregar({ percTerceiro: 30 });
  const c = Orc.calcular({ fornecedor: 'marceneiro' }, [{ valor: 1000, executorId: 1 }], [], EX);
  assert.deepEqual([...c.rep], [0]);
});

test('repasse: terceirizado usa o percentual padrão do sistema', () => {
  const { Orc } = carregar({ percTerceiro: 30 });
  const c = Orc.calcular({ fornecedor: 'marceneiro' }, [{ valor: 1000, executorId: 2, repasseTipo: 'padrao' }], [], EX);
  centavos(c.rep[0], 300);
  centavos(c.repTerc, 300);
  centavos(c.repAux, 0);
});

test('repasse: percentual próprio e valor fixo', () => {
  const { Orc } = carregar({ percTerceiro: 30 });
  const c = Orc.calcular({ fornecedor: 'marceneiro' }, [
    { valor: 1000, executorId: 2, repasseTipo: 'pct', repasseValor: 40 },
    { valor: 800, executorId: 2, repasseTipo: 'fixo', repasseValor: 250 },
  ], [], EX);
  centavos(c.rep[0], 400);
  centavos(c.rep[1], 250);
  centavos(c.repTotal, 650);
});

test('repasse: auxiliar só recebe o que foi combinado', () => {
  const { Orc } = carregar({ percTerceiro: 30 });
  const c = Orc.calcular({ fornecedor: 'marceneiro' }, [
    { valor: 500, executorId: 3 },
    { valor: 500, executorId: 3, repasseTipo: 'fixo', repasseValor: 120 },
  ], [], EX);
  assert.deepEqual([...c.rep], [0, 120]);
  centavos(c.repAux, 120);
  centavos(c.repTerc, 0);
});

test('repasse: com base "serviço + material", o material entra na proporção de cada atividade', () => {
  const { Orc } = carregar({ percTerceiro: 10, basePerc: 'servicoMaterial' });
  const c = Orc.calcular({ fornecedor: 'marceneiro' }, [
    { valor: 750, executorId: 2 }, // 75% da mão de obra
    { valor: 250, executorId: 1 },
  ], [{ qtd: 1, preco: 400 }], EX);
  centavos(c.rep[0], (750 + 300) * 0.10);
  assert.equal(c.rep[1], 0);
});

test('repasse: material não entra na base quando o cliente compra', () => {
  const { Orc } = carregar({ percTerceiro: 10, basePerc: 'servicoMaterial' });
  const c = Orc.calcular({ fornecedor: 'cliente' }, [{ valor: 1000, executorId: 2 }], [{ qtd: 1, preco: 400 }], EX);
  centavos(c.rep[0], 100);
});

test('repasse: executor desconhecido não gera repasse', () => {
  const { Orc } = carregar({ percTerceiro: 30 });
  const c = Orc.calcular({ fornecedor: 'marceneiro' }, [{ valor: 1000, executorId: 99 }], [], EX);
  assert.deepEqual([...c.rep], [0]);
});

// ---------------- saldos do serviço (financeiro)
test('financeiro: saldo a receber considera só o que já foi recebido', () => {
  const { Fin } = carregar();
  const c = Fin.calc({ valorTotal: 1000 }, [
    { status: 'recebido', valor: 300 },
    { status: 'recebido', valor: '200.50' },
    { status: 'previsto', valor: 250 },
  ], [], [], EX);
  centavos(c.recebido, 500.5);
  centavos(c.previsto, 250);
  centavos(c.saldo, 499.5);
});

test('financeiro: repasse devido, pago e saldo por executor', () => {
  const { Fin } = carregar();
  const c = Fin.calc({ valorTotal: 2000 }, [], [
    { executorId: 1, repasse: 0 },
    { executorId: 2, repasse: 300 },
    { executorId: 2, repasse: 150 },
    { executorId: 3, repasse: 100 },
  ], [
    { executorId: 2, valor: 200 },
    { executorId: 3, valor: 120 },
  ], EX);
  assert.equal(c.porEx[1], undefined, 'dono não aparece nos repasses');
  assert.deepEqual({ ...c.porEx[2] }, { devido: 450, pago: 200, saldo: 250 });
  assert.deepEqual({ ...c.porEx[3] }, { devido: 100, pago: 120, saldo: -20 }, 'pago a mais fica negativo');
});

test('financeiro: saldo é arredondado em centavos', () => {
  const { Fin } = carregar();
  const c = Fin.calc({ valorTotal: 0.3 }, [{ status: 'recebido', valor: 0.1 }, { status: 'recebido', valor: 0.2 }], [], [], EX);
  assert.equal(c.saldo, 0);
});
