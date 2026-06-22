Resolve a issue #1.

## Alterações realizadas

### `app/app.js`
- **Estado em memória**: adicionados `products` (10 produtos iniciais categorizados), `carts` (por sessionId), `orders`
- **Novas métricas Prometheus**: `pedidos_criados_total`, `pagamentos_total`, `produtos_vendidos_total`, `receita_total`, `estoque_atual` (gauge), `carrinhos_ativos` (gauge), `pedido_valor` (histograma), `checkout_duracao_segundos` (histograma)
- **CRUD de Produtos**: `GET/POST/PUT/DELETE /produtos`, `GET /produtos/:id`
- **Carrinho**: `GET/POST /carrinho?sessionId=`, `DELETE /carrinho/:index`
- **Pedidos/Checkout**: `POST /pedidos` (valida estoque, reduz inventário, gera pedido, limpa carrinho), `GET /pedidos`, `GET /pedidos/:id`
- **Pagamento simulado**: `POST /pedidos/:id/pagamento` (80% aprovação)
- **Health Check**: `GET /health`
- **Mantidos integralmente**: todos os endpoints de usuários (`/register`, `/login`, `/users`) e engenharia de caos (`/chaos/*`)

### `app/index.html`
- Frontend completamente redesenhado como **TechStore** (loja de eletrônicos)
- Grade de produtos com cards (nome, descrição, preço, estoque, categoria, botão comprar)
- Carrinho de compras interativo (adicionar, remover, visualizar total)
- Histórico de pedidos com status de pagamento e botão "Pagar"
- Painel de Engenharia de Caos preservado (4 controles)
- Console Live Output preservado
- Tráfego de rede ativo durante inundação de logs (usando endpoints do e-commerce)
