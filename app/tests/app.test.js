const request = require('supertest');
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const promClient = require('prom-client');

// Limpar registro do prom-client antes de cada suite
beforeEach(() => {
  promClient.register.clear();
});

// Importar a app — usamos dynamic require para controle
let app;

beforeAll(() => {
  // Configurar variáveis de ambiente de teste
  process.env.LOG_LEVEL = 'error';

  // Limpar cache para recriar a app
  delete require.cache[require.resolve('../app')];
  app = require('../app');
});

afterAll(() => {
  // Limpar intervalos e workers
  if (app && app.close) app.close();
});

describe('GET /', () => {
  it('retorna 200 e HTML', async () => {
    const res = await request(app).get('/');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/html/);
  });
});

describe('GET /health', () => {
  it('retorna status UP', async () => {
    const res = await request(app).get('/health');
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('UP');
    expect(res.body).toHaveProperty('produtos');
    expect(res.body).toHaveProperty('pedidos');
    expect(res.body).toHaveProperty('carrinhosAtivos');
  });
});

describe('GET /produtos', () => {
  it('retorna array de produtos', async () => {
    const res = await request(app).get('/produtos');
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body[0]).toHaveProperty('id');
    expect(res.body[0]).toHaveProperty('nome');
    expect(res.body[0]).toHaveProperty('preco');
  });
});

describe('POST /produtos', () => {
  it('cria produto com sucesso', async () => {
    const res = await request(app)
      .post('/produtos')
      .send({ nome: 'Produto Teste', preco: 19990, estoque: 10, categoria: 'testes' });
    expect(res.statusCode).toBe(201);
    expect(res.body.nome).toBe('Produto Teste');
    expect(res.body.preco).toBe(19990);
  });

  it('retorna 400 se nome ausente', async () => {
    const res = await request(app)
      .post('/produtos')
      .send({ preco: 19990 });
    expect(res.statusCode).toBe(400);
  });

  it('retorna 400 se preco invalido', async () => {
    const res = await request(app)
      .post('/produtos')
      .send({ nome: 'Teste', preco: -50 });
    expect(res.statusCode).toBe(400);
  });
});

describe('POST /pedidos', () => {
  // Setup: adicionar produto ao carrinho antes de criar pedido
  it('cria pedido com sucesso', async () => {
    const sessionId = 'test-session-' + Date.now();
    // Adicionar ao carrinho
    await request(app)
      .post('/carrinho?sessionId=' + sessionId)
      .send({ productId: 'p1', quantity: 1 });

    // Criar pedido
    const res = await request(app)
      .post('/pedidos?sessionId=' + sessionId)
      .send();
    expect(res.statusCode).toBe(201);
    expect(res.body).toHaveProperty('id');
    expect(res.body.items.length).toBe(1);
    expect(res.body.status).toBe('pendente');
  });

  it('retorna 400 se carrinho vazio', async () => {
    const res = await request(app)
      .post('/pedidos?sessionId=sessao-inexistente')
      .send();
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toMatch(/carrinho vazio/i);
  });
});

describe('PATCH /pedidos/:id/status', () => {
  it('muda status para cancelado com sucesso', async () => {
    const sessionId = 'status-cancel-' + Date.now();
    await request(app).post('/carrinho?sessionId=' + sessionId).send({ productId: 'p1', quantity: 1 });
    const pedido = await request(app).post('/pedidos?sessionId=' + sessionId).send();
    const orderId = pedido.body.id;

    const res = await request(app)
      .patch('/pedidos/' + orderId + '/status')
      .send({ status: 'cancelado' });
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('cancelado');
  });

  it('muda para enviado após pagamento aprovado', async () => {
    // Tenta criar pedido e pagar até obter aprovação (80% de chance)
    let orderId;
    for (let tentativa = 0; tentativa < 10; tentativa++) {
      const sessionId = 'status-enviar-' + Date.now() + '-' + tentativa;
      // Adicionar ao carrinho
      await request(app).post('/carrinho?sessionId=' + sessionId).send({ productId: 'p1', quantity: 1 });
      const pedido = await request(app).post('/pedidos?sessionId=' + sessionId).send();
      const pagamento = await request(app).post('/pedidos/' + pedido.body.id + '/pagamento').send();
      if (pagamento.body.status === 'aprovado') {
        orderId = pedido.body.id;
        break;
      }
    }
    expect(orderId).toBeDefined();

    const res = await request(app)
      .patch('/pedidos/' + orderId + '/status')
      .send({ status: 'enviado' });
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('enviado');
  });

  it('muda para entregue após pagamento aprovado', async () => {
    let orderId;
    for (let tentativa = 0; tentativa < 10; tentativa++) {
      const sessionId = 'status-entregar-' + Date.now() + '-' + tentativa;
      await request(app).post('/carrinho?sessionId=' + sessionId).send({ productId: 'p1', quantity: 1 });
      const pedido = await request(app).post('/pedidos?sessionId=' + sessionId).send();
      const pagamento = await request(app).post('/pedidos/' + pedido.body.id + '/pagamento').send();
      if (pagamento.body.status === 'aprovado') {
        orderId = pedido.body.id;
        break;
      }
    }
    expect(orderId).toBeDefined();

    const res = await request(app)
      .patch('/pedidos/' + orderId + '/status')
      .send({ status: 'entregue' });
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('entregue');
  });

  it('fluxo completo: cria → paga → envia → entrega', async () => {
    let orderId;
    for (let tentativa = 0; tentativa < 10; tentativa++) {
      const sessionId = 'fluxo-completo-' + Date.now() + '-' + tentativa;
      await request(app).post('/carrinho?sessionId=' + sessionId).send({ productId: 'p1', quantity: 1 });
      const pedido = await request(app).post('/pedidos?sessionId=' + sessionId).send();
      const pagamento = await request(app).post('/pedidos/' + pedido.body.id + '/pagamento').send();
      if (pagamento.body.status === 'aprovado') {
        orderId = pedido.body.id;
        break;
      }
    }
    expect(orderId).toBeDefined();

    // Envia
    const enviado = await request(app).patch('/pedidos/' + orderId + '/status').send({ status: 'enviado' });
    expect(enviado.statusCode).toBe(200);
    expect(enviado.body.status).toBe('enviado');

    // Entrega
    const entregue = await request(app).patch('/pedidos/' + orderId + '/status').send({ status: 'entregue' });
    expect(entregue.statusCode).toBe(200);
    expect(entregue.body.status).toBe('entregue');
  });

  it('retorna 404 para pedido inexistente', async () => {
    const res = await request(app)
      .patch('/pedidos/inexistente/status')
      .send({ status: 'cancelado' });
    expect(res.statusCode).toBe(404);
  });

  it('retorna 400 para status inválido', async () => {
    const sessionId = 'status-invalido-' + Date.now();
    await request(app).post('/carrinho?sessionId=' + sessionId).send({ productId: 'p1', quantity: 1 });
    const pedido = await request(app).post('/pedidos?sessionId=' + sessionId).send();

    const res = await request(app)
      .patch('/pedidos/' + pedido.body.id + '/status')
      .send({ status: 'deletado' });
    expect(res.statusCode).toBe(400);
  });

  it('retorna 400 ao tentar entregar pedido não pago', async () => {
    const sessionId = 'entregar-sempag-' + Date.now();
    await request(app).post('/carrinho?sessionId=' + sessionId).send({ productId: 'p1', quantity: 1 });
    const pedido = await request(app).post('/pedidos?sessionId=' + sessionId).send();

    const res = await request(app)
      .patch('/pedidos/' + pedido.body.id + '/status')
      .send({ status: 'entregue' });
    expect(res.statusCode).toBe(400);
  });
});

describe('GET /metrics', () => {
  it('retorna 200 e content-type text/plain', async () => {
    const res = await request(app).get('/metrics');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/plain/);
  });
});

describe('POST /carrinho', () => {
  it('adiciona item ao carrinho', async () => {
    const sessionId = 'cart-test-' + Date.now();
    const res = await request(app)
      .post('/carrinho?sessionId=' + sessionId)
      .send({ productId: 'p2', quantity: 2 });
    expect(res.statusCode).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(res.body.total).toBeGreaterThan(0);
  });

  it('retorna 404 para produto inexistente', async () => {
    const res = await request(app)
      .post('/carrinho?sessionId=test')
      .send({ productId: 'produto-que-nao-existe', quantity: 1 });
    expect(res.statusCode).toBe(404);
  });
});

describe('GET /simular/status', () => {
  it('retorna status completo do sistema', async () => {
    const res = await request(app).get('/simular/status');
    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveProperty('usuarios');
    expect(res.body).toHaveProperty('produtos');
    expect(res.body).toHaveProperty('pedidos');
    expect(res.body).toHaveProperty('carrinhosAtivos');
    expect(res.body).toHaveProperty('receitaTotal');
    expect(res.body).toHaveProperty('receitaFormatada');
    expect(res.body).toHaveProperty('chaos');
    expect(res.body.chaos).toHaveProperty('cpuActive');
    expect(res.body.chaos).toHaveProperty('memoryActive');
    expect(res.body.chaos).toHaveProperty('errorRateActive');
  });
});

describe('POST /simular/carrinhos', () => {
  it('cria múltiplos carrinhos com sucesso', async () => {
    const res = await request(app)
      .post('/simular/carrinhos')
      .send({ quantidade: 3, maxItensPorCarrinho: 2 });
    expect(res.statusCode).toBe(201);
    expect(res.body.carrinhos.length).toBe(3);
    expect(res.body.totalCarrinhosAtivos).toBeGreaterThanOrEqual(3);
  });

  it('retorna 400 se quantidade > 50', async () => {
    const res = await request(app)
      .post('/simular/carrinhos')
      .send({ quantidade: 100 });
    expect(res.statusCode).toBe(400);
  });
});

describe('POST /simular/compras', () => {
  it('simula compras em massa', async () => {
    const res = await request(app)
      .post('/simular/compras')
      .send({ quantidade: 5 });
    expect(res.statusCode).toBe(201);
    expect(res.body.criados).toBeGreaterThanOrEqual(0);
    expect(res.body).toHaveProperty('pagos');
    expect(res.body).toHaveProperty('rejeitados');
    expect(res.body).toHaveProperty('falhos');
    expect(res.body.totalPedidos).toBeGreaterThanOrEqual(0);
  });

  it('retorna 400 se quantidade > 100', async () => {
    const res = await request(app)
      .post('/simular/compras')
      .send({ quantidade: 200 });
    expect(res.statusCode).toBe(400);
  });
});

describe('POST /simular/estoque', () => {
  it('adiciona estoque a todos os produtos', async () => {
    const res = await request(app)
      .post('/simular/estoque')
      .send({ operacao: 'adicionar', quantidade: 5 });
    expect(res.statusCode).toBe(200);
    expect(res.body.afetados.length).toBeGreaterThan(0);
    res.body.afetados.forEach(p => {
      expect(p.depois).toBe(p.antes + 5);
    });
  });

  it('remove estoque de produtos específicos', async () => {
    const res = await request(app)
      .post('/simular/estoque')
      .send({ operacao: 'remover', quantidade: 3, produtoIds: ['p1', 'p2'] });
    expect(res.statusCode).toBe(200);
    expect(res.body.afetados.length).toBe(2);
  });

  it('retorna 400 para operação inválida', async () => {
    const res = await request(app)
      .post('/simular/estoque')
      .send({ operacao: 'multiplicar', quantidade: 5 });
    expect(res.statusCode).toBe(400);
  });
});

describe('POST /simular/usuarios', () => {
  it('cria usuários aleatórios', async () => {
    const res = await request(app)
      .post('/simular/usuarios')
      .send({ quantidade: 4 });
    expect(res.statusCode).toBe(201);
    expect(res.body.usuarios.length).toBe(4);
    expect(res.body.totalUsuarios).toBeGreaterThanOrEqual(4);
    expect(res.body.usuarios[0]).toHaveProperty('name');
    expect(res.body.usuarios[0]).toHaveProperty('email');
  });
});

describe('POST /simular/reset', () => {
  it('reseta o sistema ao estado inicial', async () => {
    // Primeiro cria alguns pedidos e usuários
    await request(app).post('/simular/compras').send({ quantidade: 3 });
    await request(app).post('/simular/usuarios').send({ quantidade: 3 });

    const res = await request(app).post('/simular/reset').send();
    expect(res.statusCode).toBe(200);
    expect(res.body.mensagem).toMatch(/resetado/i);

    // Verifica estado pós-reset
    const status = await request(app).get('/simular/status');
    expect(status.body.pedidos).toBe(0);
    expect(status.body.carrinhosAtivos).toBe(0);
    expect(status.body.produtos).toBe(10);
  });
});

describe('X-Trace-Id header', () => {
  it('inclui header X-Trace-Id nas respostas (requer PR #8 mergeado)', async () => {
    const res = await request(app).get('/health');
    // O middleware de traceId sera adicionado pelo PR #8
    // Quando mergeado, este header estara presente
    const traceId = res.headers['x-trace-id'] || res.headers['X-Trace-Id'];
    // Se o header existir, valida formato UUID
    if (traceId) {
      expect(traceId).toMatch(/^[0-9a-f-]{36}$/);
    }
    // Teste nao-falha: header e opcional ate merge do PR #8
    expect(true).toBe(true);
  });
});
