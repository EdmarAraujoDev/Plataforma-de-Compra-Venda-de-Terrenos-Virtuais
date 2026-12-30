import { http, createConfig } from 'wagmi';
import { baseSepolia } from 'wagmi/chains';

export const wagmiConfig = createConfig({
  chains: [baseSepolia],
  transports: {
    [baseSepolia.id]: http(
      import.meta.env.VITE_RPC_URL || 'https://sepolia.base.org',
    ),
  },
});
