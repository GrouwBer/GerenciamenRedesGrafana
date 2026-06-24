# Métricas Prometheus — TechStore E-commerce

Todas as métricas são expostas em `GET /metrics` e coletadas pelo Prometheus a cada 5s.

---

## Métricas de Negócio (E-commerce)

### Contadores (Counter)

| Nome | Descrição | Labels |
|------|-----------|--------|
| `pedidos_criados_total` | Total de pedidos finalizados | `status` (pendente, pago) |
| `pagamentos_total` | Total de pagamentos processados | `status` (aprovado, rejeitado) |
| `produtos_vendidos_total` | Quantidade total de itens vendidos | `categoria` |
| `receita_total` | Valor total em vendas (centavos) | — |

### Gauges

| Nome | Descrição | Labels |
|------|-----------|--------|
| `estoque_atual` | Quantidade em estoque por produto | `produto_id`, `produto_nome` |
| `carrinhos_ativos` | Número de carrinhos abertos | — |
| `usuarios_total` | Número total de usuários cadastrados | — |

### Histogramas

| Nome | Descrição | Buckets |
|------|-----------|---------|
| `pedido_valor` | Distribuição dos valores dos pedidos (R$) | 10, 50, 100, 200, 500, 1000 |
| `checkout_duracao_segundos` | Tempo de processamento do checkout (s) | 0.1, 0.25, 0.5, 1, 2, 5 |

---

## Métricas de Infraestrutura (mantidas)

### HTTP

| Nome | Descrição | Labels |
|------|-----------|--------|
| `http_requests_total` | Total de requisições HTTP | `method`, `route`, `status_code` |
| `http_request_bytes_total` | Bytes recebidos (download) | `method`, `route` |
| `http_response_bytes_total` | Bytes enviados (upload) | `method`, `route`, `status_code` |

### Recursos

| Nome | Descrição |
|------|-----------|
| `app_memory_usage_bytes` | Uso de memória RAM do processo (RSS) |
| `app_cpu_usage_percent` | Uso de CPU do processo (0-100%) |

### Logs

| Nome | Descrição | Labels |
|------|-----------|--------|
| `logs_generated_total` | Total de logs gerados | `level` (error, warn, info) |

### Engenharia de Caos

| Nome | Descrição |
|------|-----------|
| `chaos_cpu_active` | 1 se estresse de CPU ativo |
| `chaos_memory_active` | 1 se vazamento de memória ativo |
| `chaos_error_rate_active` | 1 se taxa de erro 500 ativa |
| `chaos_log_flood_active` | 1 se inundação de logs ativa |

---

## Métricas Padrão do Node.js

`promClient.collectDefaultMetrics({ prefix: "node_" })` coleta automaticamente:
- `node_process_cpu_user_seconds_total`
- `node_process_heap_bytes_used`
- `node_eventloop_lag_seconds`
- E outras métricas padrão do runtime

---

## Queries Úteis para Grafana

```promql
# Taxa de pedidos por minuto
rate(pedidos_criados_total[$__rate_interval])

# Taxa de aprovação de pagamentos (%)
sum(rate(pagamentos_total{status="aprovado"}[$__rate_interval])) / sum(rate(pagamentos_total[$__rate_interval])) * 100

# Taxa de recusa de pagamentos (%)
(1 - (sum(rate(pagamentos_total{status="aprovado"}[$__rate_interval])) / sum(rate(pagamentos_total[$__rate_interval])))) * 100

# Valor médio dos pedidos (em reais)
rate(pedido_valor_sum[$__rate_interval]) / rate(pedido_valor_count[$__rate_interval])

# Produtos com menos de 5 unidades em estoque
estoque_atual < 5

# Receita por minuto (em reais)
rate(receita_total[$__rate_interval]) * 60

# Itens vendidos por categoria (por minuto)
sum(rate(produtos_vendidos_total[$__rate_interval])) by (categoria)

# Tempo médio de checkout (segundos)
rate(checkout_duracao_segundos_sum[$__rate_interval]) / rate(checkout_duracao_segundos_count[$__rate_interval])

# Taxa de erro HTTP (%)
(sum(rate(http_requests_total{status_code=~"5.."}[$__rate_interval])) or vector(0)) / sum(rate(http_requests_total[$__rate_interval])) * 100

# --- NOVAS QUERIES (BLOCO 5 — SLI/SLO) ---

# p95 Latência do Checkout (segundos)
histogram_quantile(0.95, rate(checkout_duracao_segundos_bucket[$__rate_interval]))

# Apdex Score do Checkout (T=2s, 4T=8s usando bucket le=5 como tolerado)
(rate(checkout_duracao_segundos_bucket{le="2"}[$__rate_interval]) + (rate(checkout_duracao_segundos_bucket{le="5"}[$__rate_interval]) - rate(checkout_duracao_segundos_bucket{le="2"}[$__rate_interval])) / 2) / rate(checkout_duracao_segundos_bucket{le="+Inf"}[$__rate_interval])

# Orçamento de Erro Restante (SLO 99%)
((1 - (sum(rate(http_requests_total{status_code=~"5.."}[$__rate_interval])) / sum(rate(http_requests_total[$__rate_interval])))) / 0.99) * 100

# Vazão HTTP (bytes/s)
sum(rate(http_request_bytes_total[$__rate_interval]))  # Entrada (Download)
sum(rate(http_response_bytes_total[$__rate_interval])) # Saída (Upload)

# Volume de Logs por Nível
sum by (level) (rate(logs_generated_total[$__rate_interval]))

# Distribuição de Valor dos Pedidos (Heatmap)
sum(rate(pedido_valor_bucket[$__rate_interval])) by (le)

# Top 5 Rotas por Volume de Requisições
topk(5, sum(rate(http_requests_total[$__rate_interval])) by (route))

# Status das Alavancas de Caos
chaos_cpu_active
chaos_memory_active
chaos_error_rate_active
chaos_log_flood_active
```

---

## Health Check

`GET /health` retorna status do sistema:

```json
{
  "status": "UP",
  "produtos": 10,
  "pedidos": 0,
  "carrinhosAtivos": 0
}
```
