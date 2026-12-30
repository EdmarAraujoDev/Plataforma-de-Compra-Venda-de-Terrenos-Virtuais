import { http, createConfig } from 'wagmi';
import { baseSepolia, hardhat } from 'wagmi/chains';
import { injected } from 'wagmi/connectors';
import { getPlanetLandAddress } from '@virtual-planet/shared';

export const targetChainId = Number(import.meta.env.VITE_CHAIN_ID) || 84532;
export const targetChain = targetChainId === 31337 ? hardhat : baseSepolia;

const envContractAddress = import.meta.env.VITE_CONTRACT_ADDRESS?.trim();

export const planetLandContractAddress = (
  envContractAddress && envContractAddress.startsWith('0x')
    ? envContractAddress
    : getPlanetLandAddress(targetChainId)
) as `0x${string}`;

const rpcUrl = import.meta.env.VITE_RPC_URL?.trim();

export const wagmiConfig = createConfig({
  chains: [baseSepolia, hardhat],
  connectors: [injected()],
  transports: {
    [baseSepolia.id]: http(
      targetChainId === baseSepolia.id && rpcUrl
        ? rpcUrl
        : 'https://sepolia.base.org',
    ),
    [hardhat.id]: http(
      targetChainId === hardhat.id && rpcUrl
        ? rpcUrl
        : 'http://127.0.0.1:8545',
    ),
  },
});
