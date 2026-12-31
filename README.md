# Plataforma de Compra e Venda de Terrenos Virtuais

Plataforma de planeta virtual geodésico em escala urbana (**Uber H3 Resolução 5**) com globo 3D **MapLibre GL JS v5** (satélite real + relevo 3D + atmosfera), geração de malha em **Web Worker**, arquitetura **Dual-Mode (Explorar vs. Pro)**, sistema **Multi-Moeda ancorado em USD** e backend espacial **PostgreSQL/PostGIS + Redis**.

## Estrutura do Monorepo

- `apps/web`: Vite + React + TypeScript + Tailwind CSS + MapLibre GL JS v5 (`globe` projection) + `h3-js` (Web Worker) + `@tanstack/react-query` + `wagmi`/`viem`.
- `apps/api`: Node.js + Fastify + TypeScript + PostgreSQL/PostGIS (`pg`) + Redis (`ioredis`) + `@fastify/rate-limit`.
- `packages/shared`: Tipos compartilhados, máscara real da Terra (`world-atlas`), regras determinísticas de bioma/raridade/fase (`PLOT_RESOLUTION = 5`), catálogo offline de regiões (`regionNames`), helpers Multi-Moeda USD e ABI/helpers Web3.
- `packages/contracts`: Hardhat + TypeScript + `@openzeppelin/contracts` (Solidity `0.8.24`) pronto para Base Sepolia.

## Como rodar localmente

### 1. Subir PostgreSQL (PostGIS) e Redis
```powershell
docker compose up -d
```

### 2. Configurar variáveis de ambiente
Copie `.env.example` para `.env` na raiz (e/ou dentro de `apps/api` e `apps/web`):
```powershell
Copy-Item .env.example .env
```

### 3. Instalar dependências, buildar `shared` e popular o banco (Seed)
```powershell
pnpm install
pnpm --filter @virtual-planet/shared build
pnpm --filter @virtual-planet/api seed
```

### 4. Iniciar frontend e backend simultaneamente
```powershell
pnpm dev
```
- Frontend: `http://localhost:5173`
- Deep-link de terreno: `http://localhost:5173/?plot=<h3Index>`
- API + Health Check (Postgres + Redis): `http://localhost:3001/health`

## Principais Recursos

- **Globo 3D MapLibre + Web Worker H3**: projeção `globe`, satélite Esri, relevo 3D Terrarium, LOD dinâmico (Res 2 orbital → Res 5 cidade) e **Efeito Império** com fusão visual de territórios vizinhos (`cellsToMultiPolygon`) e rótulos em zoom alto.
- **Landing Page + Transição Instantânea**: página inicial cinematográfica sobre o globo ao vivo com `flyTo` para a Fase 1 — Gênesis sem recarregar o mapa.
- **Dual-Mode (Explorar vs. Pro, atalho `P`)**:
  - **Explorar**: HUD limpo, recomendações guiadas (`GET /api/plots/curated`) e linguagem acessível.
  - **Pro**: Terminal Estratégico recolhível (`GET /api/planet/pro-strategy`), radar hexagonal de vizinhança (`GET /api/plots/:h3Index/analytics`), gráficos SVG puros, mapa de calor de demanda e filtros combinados.
- **Multi-Moeda USD + Checkout Universal (Beta)**: âncora em USD (`COMMON: $15`, `RARE: $39`, `EPIC: $89`), cotações ao vivo cacheadas no Redis (`GET /api/rates`), trava de cotação por 3 minutos (`POST /api/payments/quote`) e liquidação atômica (`POST /api/payments/confirm-beta`) suportando **Pix (BRL)**, **Cartão (BRL/USD/EUR/GBP)**, **Cripto (USDC/ETH)** e **Saldo Beta ($500 USD iniciais + faucet +$100)**.
- **Guia Estratégico & Escritura Digital**: modal **"Dicas de Compra"** (atalho `?`), pulso luminoso pós-compra no globo e **Escritura Digital** compartilhável com exportação PNG nativa (1080×1350 via Canvas 2D).

## Retomar os Contratos Web3 (On-Chain)

1. Configure `RPC_URL` e `PRIVATE_KEY` no `.env`.
2. Compile e faça deploy na Base Sepolia:
```powershell
pnpm --filter @virtual-planet/contracts compile
pnpm --filter @virtual-planet/contracts deploy:base-sepolia
```
3. Atualize `PLANET_LAND_CONTRACT_ADDRESS` (API) e `VITE_CONTRACT_ADDRESS` (Web), e defina `ENABLE_CLAIM_BETA=false` para exigir mint on-chain via `/api/plots/:h3Index/sync-mint`.
