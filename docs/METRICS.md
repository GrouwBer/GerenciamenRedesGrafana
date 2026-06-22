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
rate(pedidos_criados_total[1m])

# Taxa de aprovação de pagamentos (%)
sum(rate(pagamentos_total{status="aprovado"}[5m])) / sum(rate(pagamentos_total[5m])) * 100

# Valor médio dos pedidos (em reais)
rate(pedido_valor_sum[5m]) / rate(pedido_valor_count[5m])

# Produtos com menos de 5 unidades em estoque
estoque_atual < 5

# Receita por minuto (em reais)
rate(receita_total[1m]) / 100

# Itens vendidos por categoria (por minuto)
sum(rate(produtos_vendidos_total[1m])) by (categoria)

# Tempo médio de checkout (segundos)
rate(checkout_duracao_segundos_sum[5m]) / rate(checkout_duracao_segundos_count[5m])

# Taxa de erro HTTP (%)
(sum(rate(http_requests_total{status_code=~"5.."}[1m])) or vector(0)) / sum(rate(http_requests_total[1m])) * 100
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
