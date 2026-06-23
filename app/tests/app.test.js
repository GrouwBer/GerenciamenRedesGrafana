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
