Resolve a issue #2.

## Resumo

Todas as métricas de e-commerce listadas na issue #2 foram implementadas no PR #1 (`app/app.js`):

- **Contadores**: `pedidos_criados_total`, `pagamentos_total`, `produtos_vendidos_total`, `receita_total`
- **Gauges**: `estoque_atual`, `carrinhos_ativos`
- **Histogramas**: `pedido_valor`, `checkout_duracao_segundos`
- **Métricas existentes mantidas**: `http_requests_total`, `app_cpu_usage_percent`, `app_memory_usage_bytes`, métricas de caos, etc.

## Alterações neste PR

- Adiciona `docs/METRICS.md` documentando todas as métricas (negócio + infraestrutura + caos) com nome, descrição e labels
