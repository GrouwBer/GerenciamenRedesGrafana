const express = require("express");
const path = require("path");
const crypto = require("crypto");
const { Worker, isMainThread } = require("worker_threads");
const promClient = require("prom-client");

// SE FOR UMA THREAD FILHA: Executa processamento contínuo de CPU para o Caos
if (!isMainThread) {
  while (true) {
    Math.random() * Math.random();
  }
}

// ============================================================
// CONFIGURAÇÃO DE MÉTRICAS (PROMETHEUS)
// ============================================================
promClient.collectDefaultMetrics({ prefix: "node_" });

// --- Métricas HTTP existentes ---
const httpRequestsTotal = new promClient.Counter({
  name: "http_requests_total",
  help: "Total de requisições HTTP recebidas",
  labelNames: ["method", "route", "status_code"]
});

const logsGeneratedTotal = new promClient.Counter({
  name: "logs_generated_total",
  help: "Quantidade total de logs gerados pela aplicacao",
  labelNames: ["level"]
});

const httpRequestBytesTotal = new promClient.Counter({
  name: "http_request_bytes_total",
  help: "Total de bytes recebidos (Download do Servidor) nas requisições HTTP",
  labelNames: ["method", "route"]
});

const httpResponseBytesTotal = new promClient.Counter({
  name: "http_response_bytes_total",
  help: "Total de bytes enviados (Upload do Servidor) nas respostas HTTP",
  labelNames: ["method", "route", "status_code"]
});

const appMemoryUsageBytes = new promClient.Gauge({
  name: "app_memory_usage_bytes",
  help: "Uso real de memória RAM do processo Node.js (RSS)"
});

const appCpuUsagePercent = new promClient.Gauge({
  name: "app_cpu_usage_percent",
  help: "Uso real de CPU do processo Node.js em percentual (0 a 100%)"
});

// --- Métricas de Caos existentes ---
const chaosCpuActive = new promClient.Gauge({
  name: "chaos_cpu_active",
  help: "Indica se o teste de estresse de CPU está ativo (1 = ativo, 0 = inativo)"
});

const chaosMemoryActive = new promClient.Gauge({
  name: "chaos_memory_active",
  help: "Indica se o vazamento de memória progressivo está ativo (1 = ativo, 0 = inativo)"
});

const chaosErrorRateActive = new promClient.Gauge({
  name: "chaos_error_rate_active",
  help: "Indica se a taxa de erro 500 está ativa (1 = ativa, 0 = inativa)"
});

const chaosLogFloodActive = new promClient.Gauge({
  name: "chaos_log_flood_active",
  help: "Indica se a inundação de logs está ativa (1 = ativa, 0 = inativa)"
});

// Inicializar Gauges de Caos com 0
chaosCpuActive.set(0);
chaosMemoryActive.set(0);
chaosErrorRateActive.set(0);
chaosLogFloodActive.set(0);

// --- NOVAS Métricas de E-commerce ---
const pedidosCriadosTotal = new promClient.Counter({
  name: "pedidos_criados_total",
  help: "Total de pedidos finalizados",
  labelNames: ["status"]
});

const pagamentosTotal = new promClient.Counter({
  name: "pagamentos_total",
  help: "Total de pagamentos processados",
  labelNames: ["status"]
});

const produtosVendidosTotal = new promClient.Counter({
  name: "produtos_vendidos_total",
  help: "Quantidade total de itens vendidos",
  labelNames: ["categoria"]
});

const receitaTotal = new promClient.Counter({
  name: "receita_total",
  help: "Valor total em vendas (centavos)"
});

const estoqueAtual = new promClient.Gauge({
  name: "estoque_atual",
  help: "Quantidade atual em estoque por produto",
  labelNames: ["produto_id", "produto_nome"]
});

const carrinhosAtivos = new promClient.Gauge({
  name: "carrinhos_ativos",
  help: "Número de carrinhos abertos no momento"
});

const usuariosTotal = new promClient.Gauge({
  name: "usuarios_total",
  help: "Número total de usuários cadastrados"
});

const pedidoValor = new promClient.Histogram({
  name: "pedido_valor",
  help: "Distribuição dos valores dos pedidos",
  buckets: [50, 100, 250, 500, 1000, 2000, 5000, 10000]
});

const checkoutDuracaoSegundos = new promClient.Histogram({
  name: "checkout_duracao_segundos",
  help: "Tempo de processamento do checkout em segundos",
  buckets: [0.1, 0.25, 0.5, 1, 2, 5]
});

// ============================================================
// ESTADO DO SISTEMA (Em Memória)
// ============================================================
let users = [{ id: "1", name: "Aldo Cesar", email: "aldo@empresa.com", role: "admin" }];
usuariosTotal.set(users.length);
let chaosErrorRate = false;
let cpuWorkers = [];
let memoryChunks = [];
let memoryInterval = null;
let logFloodInterval = null;

// --- Estado do E-commerce ---
let products = [
  { id: "p1", nome: "Notebook Gamer RTX 4060", descricao: "Intel i7, 16GB RAM, SSD 512GB", preco: 459900, estoque: 15, categoria: "eletronicos" },
  { id: "p2", nome: "Smartphone Galaxy S25", descricao: "128GB, Câmera 50MP, 5G", preco: 329900, estoque: 23, categoria: "eletronicos" },
  { id: "p3", nome: "Fone Bluetooth ANC", descricao: "Cancelamento de ruído ativo, 30h bateria", preco: 29990, estoque: 50, categoria: "acessorios" },
  { id: "p4", nome: "Monitor Ultrawide 34''", descricao: "3440x1440, 144Hz, Curvo", preco: 289900, estoque: 8, categoria: "eletronicos" },
  { id: "p5", nome: "Teclado Mecânico RGB", descricao: "Switch Blue, Layout ABNT2", preco: 34990, estoque: 40, categoria: "perifericos" },
  { id: "p6", nome: "Mouse Gamer 16000 DPI", descricao: "Sensor óptico, 8 botões programáveis", preco: 19990, estoque: 35, categoria: "perifericos" },
  { id: "p7", nome: "Webcam 4K Pro", descricao: "Autofoco, Microfone integrado", preco: 45990, estoque: 3, categoria: "acessorios" },
  { id: "p8", nome: "SSD NVMe 1TB", descricao: "Leitura 7000MB/s, PCIe 4.0", preco: 49990, estoque: 60, categoria: "componentes" },
  { id: "p9", nome: "Cadeira Gamer Ergonômica", descricao: "Reclinável, Apoio lombar ajustável", preco: 189900, estoque: 12, categoria: "moveis" },
  { id: "p10", nome: "Hub USB-C 7 Portas", descricao: "HDMI 4K, USB 3.0, Leitor SD", preco: 15990, estoque: 0, categoria: "acessorios" }
];

let nextProductId = 11;

let carts = {}; // { sessionId: { items: [{ productId, quantity, precoUnitario }], updatedAt: timestamp } }
let orders = []; // { id, sessionId, items, total, status, paymentStatus, createdAt }

// Inicializar gauges de estoque
products.forEach(p => {
  estoqueAtual.set({ produto_id: p.id, produto_nome: p.nome }, p.estoque);
});
carrinhosAtivos.set(0);

// ============================================================
// CONFIGURAÇÃO DE LOG LEVEL (via variável de ambiente)
// ============================================================
const LOG_LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const LOG_LEVEL = LOG_LEVELS[process.env.LOG_LEVEL] ?? LOG_LEVELS.info;

// ============================================================
// FUNÇÃO AUXILIAR DE LOGS (Formato JSON limpo para o Promtail/Loki)
// ============================================================
function emitLog(level, msg, extra = {}) {
  if (LOG_LEVELS[level] === undefined) {
    console.warn(`[emitLog] Nivel de log desconhecido: "${level}". Use: error, warn, info, debug. Mensagem original: ${msg}`);
    return;
  }
  if (LOG_LEVELS[level] > LOG_LEVEL) return;
  logsGeneratedTotal.inc({ level });
  const logEntry = {
    level,
    ts: new Date().toISOString(),
    msg,
    ...extra
  };
  // traceId é injetado pelo middleware — se presente no extra, sobe para o topo
  if (extra.traceId) {
    logEntry.traceId = extra.traceId;
  }
  console.log(JSON.stringify(logEntry));
}

// ============================================================
// INICIALIZAÇÃO DO EXPRESS
// ============================================================
const app = express();
app.use(express.json());

// ============================================================
// MIDDLEWARE DE TRACE ID (Tracing de requisições)
// ============================================================
app.use((req, res, next) => {
  req.traceId = crypto.randomUUID();
  res.setHeader("X-Trace-Id", req.traceId);
  next();
});

// ============================================================
// MIDDLEWARE DE MÉTRICAS & ERROS INJETADOS
// ============================================================
app.use((req, res, next) => {
  // Simulação de Taxa de Erro Crítica no /login
  if (chaosErrorRate && req.path === "/login") {
    if (Math.random() < 0.5) {
      emitLog("error", `Erro interno do servidor (Database Connection Timeout) na rota ${req.path}. Código de erro: 500`, { path: req.path, status_code: 500, traceId: req.traceId });
      res.status(500).json({ error: "internal_server_error_chaos" });
      httpRequestsTotal.inc({ method: req.method, route: req.path, status_code: "500" }, 1);
      const reqContentLength = req.get("Content-Length") || req.headers["content-length"];
      const reqBytes = reqContentLength ? parseInt(reqContentLength, 10) : 0;
      httpRequestBytesTotal.inc({ method: req.method, route: req.path }, reqBytes);
      httpResponseBytesTotal.inc({ method: req.method, route: req.path, status_code: "500" }, 38);
      return;
    }
  }

  res.on("finish", () => {
    const route = req.route ? req.route.path : req.path;
    const statusCode = String(res.statusCode);

    httpRequestsTotal.inc({
      method: req.method,
      route: route,
      status_code: statusCode
    }, 1);

    const reqContentLength = req.get("Content-Length") || req.headers["content-length"];
    const reqBytes = reqContentLength ? parseInt(reqContentLength, 10) : 0;
    httpRequestBytesTotal.inc({ method: req.method, route: route }, reqBytes);

    const contentLength = res.get("Content-Length");
    const bytes = contentLength ? parseInt(contentLength, 10) : 0;
    httpResponseBytesTotal.inc({ method: req.method, route: route, status_code: statusCode }, bytes);
  });
  next();
});

// ============================================================
// ROTAS DA INTERFACE VISUAL
// ============================================================
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// ============================================================
// CÁLCULO DE CPU
// ============================================================
let startCpu = process.cpuUsage();
let startTime = process.hrtime();

function getCpuUsagePercent() {
  const elapCpu = process.cpuUsage(startCpu);
  const elapTime = process.hrtime(startTime);
  startCpu = process.cpuUsage();
  startTime = process.hrtime();
  const elapTimeMS = elapTime[0] * 1000 + elapTime[1] / 1000000;
  const elapCpuMS = (elapCpu.user + elapCpu.system) / 1000;
  let percent = (elapCpuMS / elapTimeMS) * 100;
  if (percent > 100) percent = 100;
  if (isNaN(percent)) percent = 0;
  return percent;
}

// ============================================================
// ROTA DE MÉTRICAS DO PROMETHEUS
// ============================================================
app.get("/metrics", async (req, res) => {
  appMemoryUsageBytes.set(process.memoryUsage().rss);
  appCpuUsagePercent.set(getCpuUsagePercent());
  res.set("Content-Type", promClient.register.contentType);
  res.send(await promClient.register.metrics());
});

// ============================================================
// ENDPOINTS DE USUÁRIOS (AUTENTICAÇÃO & CRUD — mantidos)
// ============================================================
app.post("/register", (req, res) => {
  const { name, email } = req.body;
  const newUser = { id: crypto.randomUUID(), name, email, role: "user" };
  users.push(newUser);
  usuariosTotal.set(users.length);
  emitLog("info", `Novo usuário registrado com sucesso. E-mail: ${newUser.email}, ID: ${newUser.id}`, { userId: newUser.id, email: newUser.email, traceId: req.traceId });
  res.status(201).json(newUser);
});

app.post("/login", (req, res) => {
  const { email } = req.body;
  emitLog("info", `Tentativa de login iniciada para o e-mail: ${email}`, { email, traceId: req.traceId });
  const user = users.find(u => u.email === email);
  if (!user) {
    emitLog("warn", `Login falhou: Credenciais inválidas (E-mail não cadastrado: ${email}). Código de erro: 401`, { email, status_code: 401, traceId: req.traceId });
    return res.status(401).json({ error: "unauthorized", message: "Credenciais inválidas: e-mail não cadastrado." });
  }
  emitLog("info", `Login realizado com sucesso para o e-mail: ${email}`, { email, traceId: req.traceId });
  res.json({ token: "mock_jwt_token_payload", user });
});

app.get("/users", (req, res) => {
  res.json(users);
});

app.put("/users/:id", (req, res) => {
  const user = users.find(u => u.id === req.params.id);
  if (user) {
    user.name = req.body.name || user.name;
    user.email = req.body.email || user.email;
  }
  emitLog("info", `Dados do usuário atualizados. ID: ${req.params.id}`, { userId: req.params.id, traceId: req.traceId });
  res.json(user || { error: "not_found" });
});

app.delete("/users/:id", (req, res) => {
  users = users.filter(u => u.id !== req.params.id);
  usuariosTotal.set(users.length);
  emitLog("warn", `Usuário removido do armazenamento. ID: ${req.params.id}`, { userId: req.params.id, traceId: req.traceId });
  res.json({ success: true });
});

// ============================================================
// ENDPOINTS DO E-COMMERCE
// ============================================================

// --- CRUD de Produtos ---
app.get("/produtos", (req, res) => {
  res.json(products);
});

app.get("/produtos/:id", (req, res) => {
  const product = products.find(p => p.id === req.params.id);
  if (!product) {
    return res.status(404).json({ error: "Produto não encontrado" });
  }
  res.json(product);
});

app.post("/produtos", (req, res) => {
  const { nome, descricao, preco, estoque, categoria } = req.body;
  if (!nome || preco === undefined || preco === null) {
    return res.status(400).json({ error: "Nome e preço são obrigatórios" });
  }
  const precoParsed = parseInt(preco);
  if (isNaN(precoParsed) || precoParsed <= 0) {
    return res.status(400).json({ error: "Preço deve ser um número positivo" });
  }
  const estoqueParsed = parseInt(estoque);
  if (estoque !== undefined && estoque !== null && (isNaN(estoqueParsed) || estoqueParsed < 0)) {
    return res.status(400).json({ error: "Estoque não pode ser negativo" });
  }
  const newProduct = {
    id: `p${nextProductId++}`,
    nome,
    descricao: descricao || "",
    preco: precoParsed,
    estoque: isNaN(estoqueParsed) ? 0 : estoqueParsed,
    categoria: categoria || "geral"
  };
  products.push(newProduct);
  estoqueAtual.set({ produto_id: newProduct.id, produto_nome: newProduct.nome }, newProduct.estoque);
  emitLog("info", `Produto cadastrado: ${newProduct.nome} (ID: ${newProduct.id})`, { produtoId: newProduct.id, acao: "criar", traceId: req.traceId });
  res.status(201).json(newProduct);
});

app.put("/produtos/:id", (req, res) => {
  const product = products.find(p => p.id === req.params.id);
  if (!product) {
    return res.status(404).json({ error: "Produto não encontrado" });
  }
  if (req.body.nome) product.nome = req.body.nome;
  if (req.body.descricao) product.descricao = req.body.descricao;
  if (req.body.preco !== undefined) {
    const oldPreco = product.preco;
    product.preco = parseInt(req.body.preco);
    if (oldPreco !== product.preco) {
      emitLog("warn", `Preço alterado: ${product.nome} (ID: ${product.id}) — R$ ${(oldPreco/100).toFixed(2)} → R$ ${(product.preco/100).toFixed(2)}`, { produtoId: product.id, acao: "alterar-preco", precoAntigo: oldPreco, precoNovo: product.preco, traceId: req.traceId });
    }
  }
  if (req.body.estoque !== undefined) {
    product.estoque = parseInt(req.body.estoque);
    estoqueAtual.set({ produto_id: product.id, produto_nome: product.nome }, product.estoque);
  }
  if (req.body.categoria) product.categoria = req.body.categoria;
  emitLog("info", `Produto atualizado: ${product.nome} (ID: ${product.id})`, { produtoId: product.id, acao: "editar", traceId: req.traceId });
  res.json(product);
});

app.delete("/produtos/:id", (req, res) => {
  const product = products.find(p => p.id === req.params.id);
  if (product) {
    estoqueAtual.set({ produto_id: product.id, produto_nome: product.nome }, 0);
  }
  products = products.filter(p => p.id !== req.params.id);
  emitLog("warn", `Produto removido: ${req.params.id}`, { produtoId: req.params.id, acao: "remover", traceId: req.traceId });
  res.json({ success: true });
});

// --- Carrinho de Compras ---
app.get("/carrinho", (req, res) => {
  const sessionId = req.query.sessionId || "default";
  const cart = carts[sessionId];
  if (!cart || cart.items.length === 0) {
    return res.json({ sessionId, items: [], total: 0 });
  }
  const total = cart.items.reduce((sum, item) => sum + item.precoUnitario * item.quantity, 0);
  res.json({ sessionId, items: cart.items, total });
});

app.post("/carrinho", (req, res) => {
  const sessionId = req.query.sessionId || "default";
  const { productId, quantity } = req.body;

  if (!productId || quantity === undefined || quantity === null) {
    return res.status(400).json({ error: "productId e quantity são obrigatórios" });
  }

  const quantityParsed = parseInt(quantity);
  if (isNaN(quantityParsed) || quantityParsed <= 0 || !Number.isInteger(quantityParsed)) {
    return res.status(400).json({ error: "quantity deve ser um número inteiro positivo" });
  }

  const product = products.find(p => p.id === productId);
  if (!product) {
    return res.status(404).json({ error: "Produto não encontrado" });
  }
  if (product.estoque < quantityParsed) {
    return res.status(400).json({ error: `Estoque insuficiente. Disponível: ${product.estoque}` });
  }

  if (!carts[sessionId]) {
    carts[sessionId] = { items: [], updatedAt: Date.now() };
    carrinhosAtivos.inc(1);
  }

  const existingItem = carts[sessionId].items.find(i => i.productId === productId);
  if (existingItem) {
    existingItem.quantity += quantityParsed;
  } else {
    carts[sessionId].items.push({
      productId: product.id,
      nome: product.nome,
      precoUnitario: product.preco,
      quantity: quantityParsed
    });
  }

  carts[sessionId].updatedAt = Date.now();
  const total = carts[sessionId].items.reduce((sum, item) => sum + item.precoUnitario * item.quantity, 0);

  emitLog("info", `Item adicionado ao carrinho: ${product.nome} x${quantity}`, { sessionId, productId, quantity, traceId: req.traceId });
  res.json({ sessionId, items: carts[sessionId].items, total });
});

app.delete("/carrinho/:itemIndex", (req, res) => {
  const sessionId = req.query.sessionId || "default";
  const cart = carts[sessionId];
  if (!cart) {
    return res.status(404).json({ error: "Carrinho não encontrado" });
  }
  const index = parseInt(req.params.itemIndex);
  if (isNaN(index) || index < 0 || index >= cart.items.length) {
    return res.status(400).json({ error: "Índice de item inválido" });
  }
  const removed = cart.items[index];
  cart.items.splice(index, 1);
  cart.updatedAt = Date.now();

  if (cart.items.length === 0) {
    delete carts[sessionId];
    carrinhosAtivos.dec(1);
  }

  emitLog("info", `Item removido do carrinho: ${removed.nome}`, { sessionId, productId: removed.productId, traceId: req.traceId });
  res.json({ success: true });
});

// --- Pedidos / Checkout ---
app.post("/pedidos", (req, res) => {
  const sessionId = req.query.sessionId || "default";
  const cart = carts[sessionId];

  if (!cart || cart.items.length === 0) {
    return res.status(400).json({ error: "Carrinho vazio. Adicione produtos antes de finalizar o pedido." });
  }

  const checkoutStart = Date.now();

  // Validar estoque de todos os itens
  for (const item of cart.items) {
    const product = products.find(p => p.id === item.productId);
    if (!product) {
      return res.status(400).json({ error: `Produto ${item.productId} não encontrado` });
    }
    if (product.estoque < item.quantity) {
      return res.status(400).json({ error: `Estoque insuficiente para ${product.nome}. Disponível: ${product.estoque}` });
    }
  }

  // Reduzir estoque
  const orderItems = cart.items.map(item => {
    const product = products.find(p => p.id === item.productId);
    product.estoque -= item.quantity;
    estoqueAtual.set({ produto_id: product.id, produto_nome: product.nome }, product.estoque);
    produtosVendidosTotal.inc({ categoria: product.categoria }, item.quantity);
    // Aviso de estoque baixo
    if (product.estoque < 5) {
      emitLog("warn", `Estoque baixo: ${product.nome} (ID: ${product.id}) — apenas ${product.estoque} unidade(s) restante(s)`, { produtoId: product.id, estoque: product.estoque, traceId: req.traceId });
    }
    return { ...item };
  });

  // Calcular total
  const total = orderItems.reduce((sum, item) => sum + item.precoUnitario * item.quantity, 0);

  // Criar pedido
  const order = {
    id: `ped-${crypto.randomUUID().slice(0, 8)}`,
    sessionId,
    items: orderItems,
    total,
    status: "pendente",
    paymentStatus: "aguardando",
    createdAt: new Date().toISOString()
  };

  orders.push(order);
  pedidosCriadosTotal.inc({ status: "pendente" });
  receitaTotal.inc(total);
  pedidoValor.observe(total / 100); // em reais para o histograma

  // Limpar carrinho
  delete carts[sessionId];
  carrinhosAtivos.dec(1);

  // Calcular duração do checkout
  const checkoutDuration = (Date.now() - checkoutStart) / 1000;
  checkoutDuracaoSegundos.observe(checkoutDuration);

  emitLog("info", `Pedido criado: ${order.id} — ${orderItems.length} itens, total R$ ${(total / 100).toFixed(2)}`, {
    pedidoId: order.id,
    valor: total,
    itens: orderItems.length,
    duracaoSegundos: checkoutDuration,
    traceId: req.traceId
  });

  res.status(201).json(order);
});

app.get("/pedidos", (req, res) => {
  res.json(orders);
});

app.get("/pedidos/:id", (req, res) => {
  const order = orders.find(o => o.id === req.params.id);
  if (!order) {
    return res.status(404).json({ error: "Pedido não encontrado" });
  }
  res.json(order);
});

// --- Atualização de Status do Pedido ---
app.patch("/pedidos/:id/status", (req, res) => {
  const order = orders.find(o => o.id === req.params.id);
  if (!order) {
    return res.status(404).json({ error: "Pedido não encontrado" });
  }

  const { status: novoStatus } = req.body;
  if (!novoStatus) {
    return res.status(400).json({ error: "status é obrigatório" });
  }

  const statusValidos = ["cancelado", "entregue", "enviado"];
  if (!statusValidos.includes(novoStatus)) {
    return res.status(400).json({ error: `Status inválido: "${novoStatus}". Use um dos: ${statusValidos.join(", ")}` });
  }

  // Validar transições
  if (novoStatus === "cancelado") {
    if (order.paymentStatus === "aprovado") {
      return res.status(400).json({ error: "Pedido já foi pago. Não é possível cancelar." });
    }
    if (order.status === "entregue") {
      return res.status(400).json({ error: "Pedido já foi entregue. Não é possível cancelar." });
    }
  }

  if (novoStatus === "entregue") {
    if (order.paymentStatus !== "aprovado") {
      return res.status(400).json({ error: "Pedido precisa ser pago antes de ser entregue." });
    }
    if (order.status === "cancelado") {
      return res.status(400).json({ error: "Pedido cancelado não pode ser entregue." });
    }
  }

  if (novoStatus === "enviado") {
    if (order.paymentStatus !== "aprovado") {
      return res.status(400).json({ error: "Pedido precisa ser pago antes de ser enviado." });
    }
    if (order.status === "cancelado") {
      return res.status(400).json({ error: "Pedido cancelado não pode ser enviado." });
    }
    if (order.status === "entregue") {
      return res.status(400).json({ error: "Pedido já foi entregue." });
    }
  }

  const statusAntigo = order.status;
  order.status = novoStatus;
  pedidosCriadosTotal.inc({ status: novoStatus });

  emitLog("info", `Status do pedido ${order.id} alterado para "${novoStatus}"`, {
    pedidoId: order.id,
    statusAnterior: statusAntigo,
    statusNovo: novoStatus,
    traceId: req.traceId
  });

  res.json(order);
});

// --- Pagamento Simulado ---
app.post("/pedidos/:id/pagamento", (req, res) => {
  const order = orders.find(o => o.id === req.params.id);
  if (!order) {
    return res.status(404).json({ error: "Pedido não encontrado" });
  }
  if (order.paymentStatus === "aprovado") {
    return res.status(400).json({ error: "Pedido já foi pago" });
  }
  if (order.paymentStatus === "rejeitado") {
    return res.status(400).json({ error: "Pagamento já foi rejeitado anteriormente" });
  }

  // 80% de chance de aprovação
  const aprovado = Math.random() < 0.8;
  order.paymentStatus = aprovado ? "aprovado" : "rejeitado";
  order.status = aprovado ? "pago" : "pendente";

  pagamentosTotal.inc({ status: aprovado ? "aprovado" : "rejeitado" });

  if (aprovado) {
    pedidosCriadosTotal.inc({ status: "pago" });
  }

  emitLog(aprovado ? "info" : "warn",
    `Pagamento ${aprovado ? "aprovado" : "rejeitado"} para pedido ${order.id} — R$ ${(order.total / 100).toFixed(2)}`,
    { pedidoId: order.id, status: order.paymentStatus, valor: order.total, traceId: req.traceId }
  );

  res.json({
    pedidoId: order.id,
    status: order.paymentStatus,
    total: order.total,
    mensagem: aprovado ? "Pagamento aprovado com sucesso!" : "Pagamento rejeitado pela operadora."
  });
});

// --- Health Check ---
app.get("/health", (req, res) => {
  res.json({
    status: "UP",
    produtos: products.length,
    pedidos: orders.length,
    carrinhosAtivos: Object.keys(carts).length,
    chaos: {
      cpuActive: cpuWorkers.length > 0,
      memoryActive: !!memoryInterval,
      errorRateActive: chaosErrorRate,
      logFloodActive: !!logFloodInterval
    }
  });
});

// ============================================================
// ENDPOINTS DE SIMULAÇÃO (CENÁRIOS DE TESTE E DEMONSTRAÇÃO)
// ============================================================

// --- Status completo do sistema ---
app.get("/simular/status", (req, res) => {
  const totalEstoque = products.reduce((sum, p) => sum + p.estoque, 0);
  const produtosEsgotados = products.filter(p => p.estoque === 0).length;
  const totalReceita = orders.reduce((sum, o) => sum + o.total, 0);
  const pedidosPagos = orders.filter(o => o.paymentStatus === "aprovado").length;
  const pedidosPendentes = orders.filter(o => o.paymentStatus === "aguardando").length;
  const pedidosRejeitados = orders.filter(o => o.paymentStatus === "rejeitado").length;

  res.json({
    usuarios: users.length,
    produtos: products.length,
    produtosEsgotados,
    totalEstoque,
    carrinhosAtivos: Object.keys(carts).length,
    pedidos: orders.length,
    pedidosPagos,
    pedidosPendentes,
    pedidosRejeitados,
    receitaTotal: totalReceita,
    receitaFormatada: `R$ ${(totalReceita / 100).toFixed(2)}`,
    chaos: {
      cpuActive: cpuWorkers.length > 0,
      memoryActive: !!memoryInterval,
      errorRateActive: chaosErrorRate,
      logFloodActive: !!logFloodInterval
    }
  });
});

// --- Criar múltiplos carrinhos com produtos aleatórios ---
app.post("/simular/carrinhos", (req, res) => {
  const { quantidade = 5, maxItensPorCarrinho = 3 } = req.body;

  if (quantidade < 1 || quantidade > 50) {
    return res.status(400).json({ error: "quantidade deve estar entre 1 e 50" });
  }

  const carrinhosCriados = [];
  const produtosDisponiveis = products.filter(p => p.estoque > 0);

  if (produtosDisponiveis.length === 0) {
    return res.status(400).json({ error: "Nenhum produto com estoque disponível" });
  }

  for (let i = 0; i < quantidade; i++) {
    const sessionId = `sim-cart-${crypto.randomUUID().slice(0, 8)}`;
    const numItens = Math.floor(Math.random() * maxItensPorCarrinho) + 1;
    const items = [];

    // Embaralhar produtos disponíveis e pegar alguns
    const shuffled = [...produtosDisponiveis].sort(() => Math.random() - 0.5);
    for (let j = 0; j < Math.min(numItens, shuffled.length); j++) {
      const produto = shuffled[j];
      const qty = Math.floor(Math.random() * Math.min(3, produto.estoque)) + 1;
      items.push({
        productId: produto.id,
        nome: produto.nome,
        precoUnitario: produto.preco,
        quantity: qty
      });
    }

    carts[sessionId] = { items, updatedAt: Date.now() };
    carrinhosAtivos.inc(1);
    carrinhosCriados.push({ sessionId, itens: items.length });
  }

  emitLog("info", `${carrinhosCriados.length} carrinhos simulados criados`, {
    total: carrinhosCriados.length,
    traceId: req.traceId
  });

  res.status(201).json({
    mensagem: `${carrinhosCriados.length} carrinhos criados com sucesso`,
    carrinhos: carrinhosCriados,
    totalCarrinhosAtivos: Object.keys(carts).length
  });
});

// --- Simular compras completas (carrinho → checkout → pagamento) ---
app.post("/simular/compras", (req, res) => {
  const { quantidade = 10 } = req.body;

  if (quantidade < 1 || quantidade > 100) {
    return res.status(400).json({ error: "quantidade deve estar entre 1 e 100" });
  }

  const resultados = { criados: 0, pagos: 0, rejeitados: 0, falhos: 0 };
  const produtosDisponiveis = products.filter(p => p.estoque > 0);

  if (produtosDisponiveis.length === 0) {
    return res.status(400).json({ error: "Nenhum produto com estoque disponível" });
  }

  for (let i = 0; i < quantidade; i++) {
    const sessionId = `sim-buy-${crypto.randomUUID().slice(0, 8)}`;

    // Criar carrinho com 1 a 4 itens
    const numItens = Math.floor(Math.random() * 4) + 1;
    const shuffled = [...produtosDisponiveis].sort(() => Math.random() - 0.5);
    const items = [];
    for (let j = 0; j < Math.min(numItens, shuffled.length); j++) {
      const produto = shuffled[j];
      const qty = Math.floor(Math.random() * Math.min(3, produto.estoque)) + 1;
      items.push({
        productId: produto.id,
        nome: produto.nome,
        precoUnitario: produto.preco,
        quantity: qty
      });
    }

    // Validar estoque
    let estoqueOk = true;
    for (const item of items) {
      const produto = products.find(p => p.id === item.productId);
      if (!produto || produto.estoque < item.quantity) {
        estoqueOk = false;
        break;
      }
    }
    if (!estoqueOk) {
      resultados.falhos++;
      continue;
    }

    // Reduzir estoque e registrar vendas
    const orderItems = items.map(item => {
      const produto = products.find(p => p.id === item.productId);
      produto.estoque -= item.quantity;
      estoqueAtual.set({ produto_id: produto.id, produto_nome: produto.nome }, produto.estoque);
      produtosVendidosTotal.inc({ categoria: produto.categoria }, item.quantity);
      if (produto.estoque < 5) {
        emitLog("warn", `Estoque baixo: ${produto.nome} — ${produto.estoque} un.`, {
          produtoId: produto.id, estoque: produto.estoque, traceId: req.traceId
        });
      }
      return { ...item };
    });

    const total = orderItems.reduce((sum, item) => sum + item.precoUnitario * item.quantity, 0);

    // Criar pedido
    const orderId = `ped-${crypto.randomUUID().slice(0, 8)}`;
    const aprovado = Math.random() < 0.8;
    const order = {
      id: orderId,
      sessionId,
      items: orderItems,
      total,
      status: aprovado ? "pago" : "pendente",
      paymentStatus: aprovado ? "aprovado" : "rejeitado",
      createdAt: new Date().toISOString()
    };

    orders.push(order);
    pedidosCriadosTotal.inc({ status: aprovado ? "pago" : "pendente" });
    pagamentosTotal.inc({ status: aprovado ? "aprovado" : "rejeitado" });
    receitaTotal.inc(aprovado ? total : 0);
    pedidoValor.observe(total / 100);

    resultados.criados++;
    if (aprovado) resultados.pagos++;
    else resultados.rejeitados++;
  }

  emitLog("info", `Simulação de compras: ${resultados.criados} pedidos (${resultados.pagos} pagos, ${resultados.rejeitados} rejeitados, ${resultados.falhos} falhos)`, {
    ...resultados, traceId: req.traceId
  });

  res.status(201).json({
    mensagem: `${resultados.criados} compras simuladas`,
    ...resultados,
    totalPedidos: orders.length
  });
});

// --- Ajustar estoque de produtos em lote ---
app.post("/simular/estoque", (req, res) => {
  const { operacao = "adicionar", produtoIds, quantidade = 10 } = req.body;

  if (!["adicionar", "remover", "definir"].includes(operacao)) {
    return res.status(400).json({ error: "operacao deve ser: adicionar, remover ou definir" });
  }

  const qty = parseInt(quantidade);
  if (isNaN(qty) || qty < 0) {
    return res.status(400).json({ error: "quantidade deve ser um número >= 0" });
  }

  let alvos = products;
  if (produtoIds && Array.isArray(produtoIds) && produtoIds.length > 0) {
    alvos = products.filter(p => produtoIds.includes(p.id));
  }

  const afetados = [];
  for (const p of alvos) {
    const oldStock = p.estoque;
    if (operacao === "adicionar") p.estoque += qty;
    else if (operacao === "remover") p.estoque = Math.max(0, p.estoque - qty);
    else p.estoque = qty; // definir

    estoqueAtual.set({ produto_id: p.id, produto_nome: p.nome }, p.estoque);
    afetados.push({ id: p.id, nome: p.nome, antes: oldStock, depois: p.estoque });

    if (p.estoque < 5 && oldStock >= 5) {
      emitLog("warn", `Estoque baixo após ajuste: ${p.nome} — ${p.estoque} un.`, {
        produtoId: p.id, estoque: p.estoque, traceId: req.traceId
      });
    }
  }

  emitLog("info", `Estoque ajustado: ${operacao} ${qty} un. em ${afetados.length} produto(s)`, {
    operacao, quantidade: qty, afetados: afetados.length, traceId: req.traceId
  });

  res.json({ mensagem: `Estoque ${operacao}: ${qty} un. em ${afetados.length} produto(s)`, afetados });
});

// --- Gerar usuários aleatórios ---
app.post("/simular/usuarios", (req, res) => {
  const { quantidade = 5 } = req.body;

  if (quantidade < 1 || quantidade > 100) {
    return res.status(400).json({ error: "quantidade deve estar entre 1 e 100" });
  }

  const nomes = ["Carlos Silva", "Ana Souza", "Pedro Lima", "Mariana Costa", "João Oliveira",
    "Beatriz Santos", "Lucas Almeida", "Fernanda Rocha", "Rafael Martins", "Juliana Pereira"];
  const dominios = ["gmail.com", "outlook.com", "empresa.com", "yahoo.com.br", "hotmail.com"];

  const criados = [];
  for (let i = 0; i < quantidade; i++) {
    const nome = nomes[Math.floor(Math.random() * nomes.length)] + (Math.random() < 0.3 ? ` ${Math.floor(Math.random() * 900 + 100)}` : "");
    const email = nome.toLowerCase().replace(/\s/g, ".").normalize("NFD").replace(/[\u0300-\u036f]/g, "") +
      Math.floor(Math.random() * 100) + "@" + dominios[Math.floor(Math.random() * dominios.length)];
    const user = { id: crypto.randomUUID(), name: nome, email, role: Math.random() < 0.15 ? "admin" : "user" };
    users.push(user);
    criados.push({ id: user.id, name: user.name, email: user.email, role: user.role });
  }
  usuariosTotal.set(users.length);

  emitLog("info", `${criados.length} usuários simulados criados`, {
    total: criados.length, traceId: req.traceId
  });

  res.status(201).json({ mensagem: `${criados.length} usuários criados`, usuarios: criados, totalUsuarios: users.length });
});

// --- Resetar estado do sistema ---
app.post("/simular/reset", (req, res) => {
  // Resetar produtos ao estado inicial
  products = [
    { id: "p1", nome: "Notebook Gamer RTX 4060", descricao: "Intel i7, 16GB RAM, SSD 512GB", preco: 459900, estoque: 15, categoria: "eletronicos" },
    { id: "p2", nome: "Smartphone Galaxy S25", descricao: "128GB, Câmera 50MP, 5G", preco: 329900, estoque: 23, categoria: "eletronicos" },
    { id: "p3", nome: "Fone Bluetooth ANC", descricao: "Cancelamento de ruído ativo, 30h bateria", preco: 29990, estoque: 50, categoria: "acessorios" },
    { id: "p4", nome: "Monitor Ultrawide 34''", descricao: "3440x1440, 144Hz, Curvo", preco: 289900, estoque: 8, categoria: "eletronicos" },
    { id: "p5", nome: "Teclado Mecânico RGB", descricao: "Switch Blue, Layout ABNT2", preco: 34990, estoque: 40, categoria: "perifericos" },
    { id: "p6", nome: "Mouse Gamer 16000 DPI", descricao: "Sensor óptico, 8 botões programáveis", preco: 19990, estoque: 35, categoria: "perifericos" },
    { id: "p7", nome: "Webcam 4K Pro", descricao: "Autofoco, Microfone integrado", preco: 45990, estoque: 3, categoria: "acessorios" },
    { id: "p8", nome: "SSD NVMe 1TB", descricao: "Leitura 7000MB/s, PCIe 4.0", preco: 49990, estoque: 60, categoria: "componentes" },
    { id: "p9", nome: "Cadeira Gamer Ergonômica", descricao: "Reclinável, Apoio lombar ajustável", preco: 189900, estoque: 12, categoria: "moveis" },
    { id: "p10", nome: "Hub USB-C 7 Portas", descricao: "HDMI 4K, USB 3.0, Leitor SD", preco: 15990, estoque: 0, categoria: "acessorios" }
  ];
  nextProductId = 11;

  // Resetar gauges de estoque
  products.forEach(p => {
    estoqueAtual.set({ produto_id: p.id, produto_nome: p.nome }, p.estoque);
  });

  // Limpar carrinhos
  const cartsCount = Object.keys(carts).length;
  Object.keys(carts).forEach(k => delete carts[k]);
  carrinhosAtivos.set(0);

  // Resetar pedidos (mantendo o array, mas limpando)
  // Nota: counters do Prometheus não resetam (são acumulativos), mas o estado volta ao inicial
  orders = [];

  // Resetar usuários
  users = [{ id: "1", name: "Aldo Cesar", email: "aldo@empresa.com", role: "admin" }];
  usuariosTotal.set(users.length);

  // Desativar todos os experimentos de caos
  chaosErrorRate = false;
  chaosErrorRateActive.set(0);
  cpuWorkers.forEach(w => w.terminate());
  cpuWorkers = [];
  chaosCpuActive.set(0);
  if (memoryInterval) { clearInterval(memoryInterval); memoryInterval = null; }
  memoryChunks = [];
  chaosMemoryActive.set(0);
  if (logFloodInterval) { clearInterval(logFloodInterval); logFloodInterval = null; }
  chaosLogFloodActive.set(0);

  if (global.gc) global.gc();

  emitLog("warn", "Sistema resetado ao estado inicial", { traceId: req.traceId });

  res.json({
    mensagem: "Sistema resetado com sucesso",
    carrinhosRemovidos: cartsCount,
    estado: { produtos: products.length, usuarios: users.length, pedidos: 0, carrinhosAtivos: 0 }
  });
});

// ============================================================
// ENDPOINTS DE ENGENHARIA DE CAOS (mantidos integralmente)
// ============================================================
app.post("/chaos/error-rate", (req, res) => {
  chaosErrorRate = !!req.body.active;
  chaosErrorRateActive.set(chaosErrorRate ? 1 : 0);
  res.json({ active: chaosErrorRate });
});

app.post("/chaos/cpu-overload", (req, res) => {
  const { active } = req.body;
  if (active && cpuWorkers.length === 0) {
    for (let i = 0; i < 4; i++) {
      cpuWorkers.push(new Worker(__filename));
    }
  } else if (!active && cpuWorkers.length > 0) {
    cpuWorkers.forEach(w => w.terminate());
    cpuWorkers = [];
  }
  chaosCpuActive.set(cpuWorkers.length > 0 ? 1 : 0);
  res.json({ active: cpuWorkers.length > 0 });
});

app.post("/chaos/memory-overload", (req, res) => {
  const { active } = req.body;
  if (active) {
    if (!memoryInterval) {
      memoryInterval = setInterval(() => {
        const chunk = Buffer.alloc(40 * 1024 * 1024, "X");
        memoryChunks.push(chunk);
      }, 1000);
    }
  } else {
    if (memoryInterval) {
      clearInterval(memoryInterval);
      memoryInterval = null;
    }
    memoryChunks = [];
    if (global.gc) global.gc();
  }
  chaosMemoryActive.set(memoryInterval ? 1 : 0);
  res.json({ active: !!memoryInterval });
});

app.post("/chaos/log-flood", (req, res) => {
  const { active } = req.body;
  if (active) {
    if (!logFloodInterval) {
      logFloodInterval = setInterval(() => {
        const isSuccess = Math.random() < 0.2;
        if (isSuccess) {
          const email = "aldo@empresa.com";
          emitLog("info", `Login realizado com sucesso para o e-mail: ${email}`, { email, traceId: "chaos-log-flood-worker" });
        } else {
          const email = `usuario-inexistente-${Math.floor(Math.random() * 1000)}@empresa.com`;
          emitLog("warn", `Login falhou: Credenciais inválidas (E-mail não cadastrado: ${email}). Código de erro: 401`, { email, status_code: 401, traceId: "chaos-log-flood-worker" });
        }
      }, 200);
    }
  } else {
    if (logFloodInterval) {
      clearInterval(logFloodInterval);
      logFloodInterval = null;
    }
  }
  chaosLogFloodActive.set(logFloodInterval ? 1 : 0);
  res.json({ active: !!logFloodInterval });
});

// ============================================================
// INICIALIZAÇÃO DO SERVIDOR
// ============================================================
if (require.main === module) {
  app.listen(3000, () => {
    emitLog("info", "Servidor de e-commerce com observabilidade iniciado na porta 3000", { port: 3000, traceId: "server-startup" });
  });
}

module.exports = app;
