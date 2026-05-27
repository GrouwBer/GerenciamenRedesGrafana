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

// CONFIGURAÇÃO DE MÉTRICAS (PROMETHEUS)
promClient.collectDefaultMetrics({ prefix: "node_" });

const httpRequestsTotal = new promClient.Counter({
  name: "http_requests_total",
  help: "Total de requisições HTTP recebidas",
  labelNames: ["method", "route", "status_code"]
});

// Novas Métricas Escolares (CPU, Memória, Rede, Quantidade de Logs)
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


const app = express();
app.use(express.json());

// ESTADO DO SISTEMA (Em Memória)
let users = [{ id: "1", name: "Aldo Cesar", email: "aldo@empresa.com", role: "admin" }];
let chaosErrorRate = false;
let cpuWorkers = [];
let memoryChunks = [];
let memoryInterval = null;
let logFloodInterval = null; // <-- Controle da inundação de logs

// FUNÇÃO AUXILIAR DE LOGS (Formato JSON limpo para o Promtail/Loki)
function emitLog(level, msg, extra = {}) {
  // Incrementar quantidade de logs gerados
  logsGeneratedTotal.inc({ level });

  console.log(JSON.stringify({
    level,
    ts: new Date().toISOString(),
    msg,
    ...extra
  }));
}

// MIDDLEWARE DE MÉTRICAS & ERROS INJETADOS
app.use((req, res, next) => {
  // Simulação de Taxa de Erro Crítica no /login
  if (chaosErrorRate && req.path === "/login") {
    if (Math.random() < 0.5) {
      emitLog("error", `Erro interno do servidor (Database Connection Timeout) na rota ${req.path}. Código de erro: 500`, { path: req.path, status_code: 500 });
      res.status(500).json({ error: "internal_server_error_chaos" });
      
      // Registrar a métrica de erro antes de abortar
      httpRequestsTotal.inc({ method: req.method, route: req.path, status_code: "500" }, 1);
      
      // Registrar tráfego de rede para erro de login (Download e Upload)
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
    
    // Incrementar requisições HTTP totais
    httpRequestsTotal.inc({
      method: req.method,
      route: route,
      status_code: statusCode
    }, 1);

    // Incrementar bytes recebidos (Download do Servidor / Request)
    const reqContentLength = req.get("Content-Length") || req.headers["content-length"];
    const reqBytes = reqContentLength ? parseInt(reqContentLength, 10) : 0;
    httpRequestBytesTotal.inc({
      method: req.method,
      route: route
    }, reqBytes);

    // Incrementar bytes enviados (Upload do Servidor / Response)
    const contentLength = res.get("Content-Length");
    const bytes = contentLength ? parseInt(contentLength, 10) : 0;
    httpResponseBytesTotal.inc({
      method: req.method,
      route: route,
      status_code: statusCode
    }, bytes);
  });
  next();
});

// ROTAS DA INTERFACE VISUAL
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// Variáveis e função auxiliar para calcular o uso real de CPU do processo Node.js (0 a 100%)
let startCpu = process.cpuUsage();
let startTime = process.hrtime();

function getCpuUsagePercent() {
  const elapCpu = process.cpuUsage(startCpu);
  const elapTime = process.hrtime(startTime);
  
  // Reseta referências para o próximo intervalo de cálculo
  startCpu = process.cpuUsage();
  startTime = process.hrtime();
  
  const elapTimeMS = elapTime[0] * 1000 + elapTime[1] / 1000000;
  const elapCpuMS = (elapCpu.user + elapCpu.system) / 1000;
  
  let percent = (elapCpuMS / elapTimeMS) * 100;
  if (percent > 100) percent = 100;
  if (isNaN(percent)) percent = 0;
  
  return percent;
}

// ROTA DE MÉTRICAS DO PROMETHEUS
app.get("/metrics", async (req, res) => {
  // Atualizar uso de memória real da aplicação na hora da raspagem
  appMemoryUsageBytes.set(process.memoryUsage().rss);
  
  // Atualizar uso de CPU real da aplicação na hora da raspagem
  appCpuUsagePercent.set(getCpuUsagePercent());
  
  res.set("Content-Type", promClient.register.contentType);
  res.send(await promClient.register.metrics());
});

// ENDPOINTS DA APLICAÇÃO (AUTENTICAÇÃO & CRUD)
app.post("/register", (req, res) => {
  const { name, email } = req.body;
  const newUser = { id: crypto.randomUUID(), name, email, role: "user" };
  users.push(newUser);
  emitLog("info", `Novo usuário registrado com sucesso. E-mail: ${newUser.email}, ID: ${newUser.id}`, { userId: newUser.id, email: newUser.email });
  res.status(201).json(newUser);
});

app.post("/login", (req, res) => {
  const { email } = req.body;
  emitLog("info", `Tentativa de login iniciada para o e-mail: ${email}`, { email });

  const user = users.find(u => u.email === email);
  if (!user) {
    emitLog("warn", `Login falhou: Credenciais inválidas (E-mail não cadastrado: ${email}). Código de erro: 401`, { email, status_code: 401 });
    return res.status(401).json({ error: "unauthorized", message: "Credenciais inválidas: e-mail não cadastrado." });
  }

  emitLog("info", `Login realizado com sucesso para o e-mail: ${email}`, { email });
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
  emitLog("info", `Dados do usuário atualizados. ID: ${req.params.id}`, { userId: req.params.id });
  res.json(user || { error: "not_found" });
});

app.delete("/users/:id", (req, res) => {
  users = users.filter(u => u.id !== req.params.id);
  emitLog("warn", `Usuário removido do armazenamento. ID: ${req.params.id}`, { userId: req.params.id });
  res.json({ success: true });
});

// ENDPOINTS DE ENGENHARIA DE CAOS (LIGAR / DESLIGAR)
app.post("/chaos/error-rate", (req, res) => {
  chaosErrorRate = !!req.body.active;
  chaosErrorRateActive.set(chaosErrorRate ? 1 : 0); // Atualizar Gauge para Prometheus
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
  chaosCpuActive.set(cpuWorkers.length > 0 ? 1 : 0); // Atualizar Gauge para Prometheus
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
  chaosMemoryActive.set(memoryInterval ? 1 : 0); // Atualizar Gauge para Prometheus
  res.json({ active: !!memoryInterval });
});

// NOVO: Endpoint para inundar o terminal de logs automaticamente
app.post("/chaos/log-flood", (req, res) => {
  const { active } = req.body;
  if (active) {
    if (!logFloodInterval) {
      logFloodInterval = setInterval(() => {
        // Envia logs repetidos de tentativas de login (tanto com sucesso quanto com erro 401)
        const isSuccess = Math.random() < 0.2; // 20% sucesso, 80% falha 401
        if (isSuccess) {
          const email = "aldo@empresa.com";
          emitLog("info", `Login realizado com sucesso para o e-mail: ${email}`, { email });
        } else {
          const email = `usuario-inexistente-${Math.floor(Math.random() * 1000)}@empresa.com`;
          emitLog("warn", `Login falhou: Credenciais inválidas (E-mail não cadastrado: ${email}). Código de erro: 401`, { email, status_code: 401 });
        }
      }, 200); // 5 logs por segundo
    }
  } else {
    if (logFloodInterval) {
      clearInterval(logFloodInterval);
      logFloodInterval = null;
    }
  }
  chaosLogFloodActive.set(logFloodInterval ? 1 : 0); // Atualizar Gauge para Prometheus
  res.json({ active: !!logFloodInterval });
});

app.listen(3000, () => {
  emitLog("info", "Servidor de observabilidade simplificado iniciado com sucesso na porta 3000", { port: 3000 });
});