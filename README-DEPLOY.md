# Células e Discipulado — deploy (GitHub + Render)

© Victor Ryan Severino de Morais. Todos os direitos reservados.

Servidor standalone (Bun + SQLite local) do app **Células e Discipulado**, no mesmo padrão do Cuzinho e Cuzão online.

## Rodar local
```bash
bun install
PORT=8787 bun server.ts
# abrir http://localhost:8787  ·  saúde: /health
```

## Subir no Render (1 vez)
1. Render → **New +** → **Web Service** → conectar o repositório GitHub `celulas-e-discipulado` (privado: autorizar o Render a ler o repo).
2. Runtime **Docker**, plano **Free**. O `render.yaml` já define nome e health check `/health`.
3. **Create Web Service** e esperar ficar **Live**.

## Atualizar depois
Push no GitHub → Render → **Manual Deploy → Deploy latest commit** → esperar **Live**.

## Avisos honestos (plano Free)
- Dorme após ~15 min sem uso; primeira abertura demora ~30-60s.
- Disco efêmero: banco SQLite e arquivos enviados podem resetar em restart/deploy. Para dados permanentes, próxima etapa é banco externo (ex.: Supabase) ou disco pago.
