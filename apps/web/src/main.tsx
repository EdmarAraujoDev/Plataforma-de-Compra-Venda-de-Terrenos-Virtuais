import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WagmiProvider } from 'wagmi';
import { BetaSessionProvider } from './contexts/BetaSessionContext';
import { CurrencyProvider } from './contexts/CurrencyContext';
import { ExperienceModeProvider } from './contexts/ExperienceModeContext';
import { wagmiConfig } from './lib/wagmi';
import App from './App';
import './index.css';

const queryClient = new QueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <BetaSessionProvider>
          <ExperienceModeProvider>
            <CurrencyProvider>
              <App />
            </CurrencyProvider>
          </ExperienceModeProvider>
        </BetaSessionProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);
