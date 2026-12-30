import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  ACTIVE_RELEASE_PHASE,
  getPlanetLandAddress,
  PLATFORM_FEE_BPS,
  type ReleasePhase,
} from '@virtual-planet/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const chainId = Number(process.env.CHAIN_ID) || 84532;
const rawPhase = Number(process.env.ACTIVE_RELEASE_PHASE);
const activeReleasePhase: ReleasePhase =
  rawPhase === 1 || rawPhase === 2 || rawPhase === 3
    ? rawPhase
    : ACTIVE_RELEASE_PHASE;

export const env = {
  port: Number(process.env.PORT) || 3001,
  host: process.env.HOST || '0.0.0.0',
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/virtual_planet',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  rpcUrl: process.env.RPC_URL || 'https://sepolia.base.org',
  chainId,
  planetLandContractAddress: (process.env.PLANET_LAND_CONTRACT_ADDRESS ||
    getPlanetLandAddress(chainId)) as `0x${string}`,
  activeReleasePhase,
  enableClaimBeta: process.env.ENABLE_CLAIM_BETA !== 'false',
  platformFeeBps:
    Number(process.env.PLATFORM_FEE_BPS) >= 0
      ? Number(process.env.PLATFORM_FEE_BPS)
      : PLATFORM_FEE_BPS,
};
