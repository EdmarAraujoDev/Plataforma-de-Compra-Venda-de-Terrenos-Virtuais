# Plataforma de Compra e Venda de Terrenos Virtuais

Plataforma de planeta virtual geodésico em escala urbana (**Uber H3 Resolução 5**) com globo 3D interativo, LOD hierárquico dinâmico, backend espacial PostgreSQL/PostGIS, cache Redis e marketplace secundário off-chain.

## Estrutura do Monorepo

- `apps/web`: Vite + React + TypeScript + Tailwind CSS + Three.js (`@react-three/fiber`, `@react-three/drei`) + `h3-js` + `wagmi`/`viem`.
- `apps/api`: Node.js + Fastify + TypeScript + PostgreSQL/PostGIS (`pg`) + Redis (`ioredis`) + `@fastify/rate-limit`.
- `packages/shared`: Tipos compartilhados, máscara real da Terra (`world-atlas`), regras determinísticas de bioma/raridade/fase (`PLOT_RESOLUTION = 5`) e ABI/helpers Web3.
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
- API + Health Check (Postgres + Redis): `http://localhost:3001/health`

## Recursos prontos na Beta off-chain

- **Globo Terrestre 3D com LOD Dinâmico**: visão orbital em Resolução 2 até escala de cidade em Resolução 5 (`6.174` lotes na Fase 1 — Gênesis) com culling e proteção multi-touch.
- **Sessão Beta por Apelido**: criação de perfil local (`POST /api/beta-auth/session`), saldo simulado (`5.000000 ETH`) e faucet (`+1 ETH`, máx. `20 ETH`).
- **Compra Primária e Personalização**: `claim-beta` transacional, painel **Meus Terrenos** com fly-to orbital e edição de `label`, `description` e `customColor` refletida no globo.
- **Marketplace Secundário e Economia**: listagem, cancelamento e compra atômica com taxa de plataforma (`PLATFORM_FEE_BPS = 500`, `5%`), histórico de transações, busca (`Ctrl+K`), filtros combinados e Painel Econômico.

## Retomar os Contratos Web3 (On-Chain)

1. Configure `RPC_URL` e `PRIVATE_KEY` no `.env`.
2. Compile e faça deploy na Base Sepolia:
```powershell
pnpm --filter @virtual-planet/contracts compile
pnpm --filter @virtual-planet/contracts deploy:base-sepolia
```
3. Atualize `PLANET_LAND_CONTRACT_ADDRESS` (API) e `VITE_CONTRACT_ADDRESS` (Web), e defina `ENABLE_CLAIM_BETA=false` para exigir mint on-chain via `/api/plots/:h3Index/sync-mint`.
