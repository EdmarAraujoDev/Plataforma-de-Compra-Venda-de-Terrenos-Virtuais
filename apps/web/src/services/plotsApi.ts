import type {
  BetaSessionResponse,
  BetaUser,
  BuyListingResponse,
  CheckoutQuote,
  CuratedPlotItem,
  ExchangeRatesSnapshot,
  LandPlot,
  MarketplaceListing,
  PaymentMethod,
  PlanetEconomyStats,
  PlanetStats,
  PlotActivityItem,
  PlotNeighborhoodAnalytics,
  PlotOverviewItem,
  PlotSearchResult,
  PlotTransaction,
  ProStrategyOverview,
  SupportedCurrency,
  UpdatePlotCustomizationInput,
} from '@virtual-planet/shared';

const API_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:3001';

export type MarketplaceSort = 'recent' | 'price_asc' | 'price_desc';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function parseErrorMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    error?: string;
  } | null;
  return body?.error || fallback;
}

export async function createBetaSession(
  displayName: string,
  sessionToken?: string,
): Promise<BetaSessionResponse> {
  const response = await fetch(`${API_BASE_URL}/api/beta-auth/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName, sessionToken }),
  });

  if (!response.ok) {
    throw new ApiError(
      await parseErrorMessage(response, 'Falha ao criar sessão Beta'),
      response.status,
    );
  }

  return (await response.json()) as BetaSessionResponse;
}

export async function fetchBetaMe(token: string): Promise<BetaUser> {
  const response = await fetch(`${API_BASE_URL}/api/beta-auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    throw new ApiError(
      await parseErrorMessage(response, 'Sessão Beta inválida'),
      response.status,
    );
  }

  return (await response.json()) as BetaUser;
}

export async function requestBetaFaucet(token: string): Promise<BetaUser> {
  const response = await fetch(`${API_BASE_URL}/api/beta-auth/faucet`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    throw new ApiError(
      await parseErrorMessage(response, 'Falha ao solicitar saldo Beta'),
      response.status,
    );
  }

  return (await response.json()) as BetaUser;
}

export async function fetchPlanetStats(): Promise<PlanetStats> {
  const response = await fetch(`${API_BASE_URL}/api/planet/stats`);
  if (!response.ok) {
    throw new ApiError(
      'Falha ao carregar estatísticas do planeta',
      response.status,
    );
  }
  return (await response.json()) as PlanetStats;
}

export async function fetchPlanetEconomy(): Promise<PlanetEconomyStats> {
  const response = await fetch(`${API_BASE_URL}/api/planet/economy`);
  if (!response.ok) {
    throw new ApiError(
      'Falha ao carregar painel econômico do planeta',
      response.status,
    );
  }
  return (await response.json()) as PlanetEconomyStats;
}

export async function fetchPlanetActivity(
  limit = 20,
): Promise<PlotActivityItem[]> {
  const response = await fetch(
    `${API_BASE_URL}/api/planet/activity?limit=${limit}`,
  );
  if (!response.ok) {
    throw new ApiError(
      'Falha ao carregar atividade recente do planeta',
      response.status,
    );
  }
  return (await response.json()) as PlotActivityItem[];
}

export async function searchPlots(query: string): Promise<PlotSearchResult[]> {
  const response = await fetch(
    `${API_BASE_URL}/api/plots/search?q=${encodeURIComponent(query)}`,
  );
  if (!response.ok) {
    throw new ApiError('Falha ao buscar lotes', response.status);
  }
  return (await response.json()) as PlotSearchResult[];
}

export async function fetchPlotsOverview(
  macroRes: 2 | 3 = 2,
): Promise<PlotOverviewItem[]> {
  const response = await fetch(
    `${API_BASE_URL}/api/plots/overview?macroRes=${macroRes}`,
  );
  if (!response.ok) {
    throw new ApiError(
      'Falha ao carregar visão orbital do planeta',
      response.status,
    );
  }
  return (await response.json()) as PlotOverviewItem[];
}

export async function fetchPlotsByBbox(
  bbox: [number, number, number, number],
  signal?: AbortSignal,
): Promise<LandPlot[]> {
  const response = await fetch(
    `${API_BASE_URL}/api/plots?bbox=${encodeURIComponent(bbox.join(','))}`,
    { signal },
  );
  if (!response.ok) {
    throw new ApiError('Falha ao carregar lotes da região', response.status);
  }
  return (await response.json()) as LandPlot[];
}

export async function fetchPlotsByParents(
  parents: string[],
  signal?: AbortSignal,
): Promise<LandPlot[]> {
  if (parents.length === 0) return [];
  const response = await fetch(
    `${API_BASE_URL}/api/plots?parents=${encodeURIComponent(parents.join(','))}`,
    { signal },
  );
  if (!response.ok) {
    throw new ApiError('Falha ao carregar lotes da região', response.status);
  }
  return (await response.json()) as LandPlot[];
}

export async function fetchPlots(): Promise<LandPlot[]> {
  const response = await fetch(`${API_BASE_URL}/api/plots`);
  if (!response.ok) {
    throw new ApiError('Falha ao carregar lotes do servidor', response.status);
  }
  return (await response.json()) as LandPlot[];
}

export async function fetchMyPlots(token: string): Promise<LandPlot[]> {
  const response = await fetch(`${API_BASE_URL}/api/my-plots`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new ApiError(
      await parseErrorMessage(response, 'Falha ao carregar seus terrenos'),
      response.status,
    );
  }
  return (await response.json()) as LandPlot[];
}

export async function fetchPlotDetails(h3Index: string): Promise<LandPlot> {
  const response = await fetch(
    `${API_BASE_URL}/api/plots/${encodeURIComponent(h3Index)}`,
  );
  if (!response.ok) {
    throw new ApiError(
      'Falha ao consultar detalhes do lote',
      response.status,
    );
  }
  return (await response.json()) as LandPlot;
}

export async function fetchPlotHistory(
  h3Index: string,
): Promise<PlotTransaction[]> {
  const response = await fetch(
    `${API_BASE_URL}/api/plots/${encodeURIComponent(h3Index)}/history`,
  );
  if (!response.ok) {
    throw new ApiError(
      'Falha ao consultar histórico do lote',
      response.status,
    );
  }
  return (await response.json()) as PlotTransaction[];
}

export async function syncMintPlot(
  h3Index: string,
  txHash: string,
): Promise<LandPlot> {
  const response = await fetch(
    `${API_BASE_URL}/api/plots/${encodeURIComponent(h3Index)}/sync-mint`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ txHash }),
    },
  );

  if (!response.ok) {
    throw new ApiError(
      await parseErrorMessage(
        response,
        'Falha ao sincronizar mint com o servidor',
      ),
      response.status,
    );
  }

  return (await response.json()) as LandPlot;
}

export async function claimBetaPlot(
  h3Index: string,
  token: string,
): Promise<LandPlot & { buyerBalance?: string }> {
  const response = await fetch(
    `${API_BASE_URL}/api/plots/${encodeURIComponent(h3Index)}/claim-beta`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );

  if (!response.ok) {
    throw new ApiError(
      await parseErrorMessage(response, 'Falha ao reivindicar lote'),
      response.status,
    );
  }

  return (await response.json()) as LandPlot & { buyerBalance?: string };
}

export async function updatePlotCustomization(
  h3Index: string,
  input: UpdatePlotCustomizationInput,
  token: string,
): Promise<LandPlot> {
  const response = await fetch(
    `${API_BASE_URL}/api/plots/${encodeURIComponent(h3Index)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(input),
    },
  );

  if (!response.ok) {
    throw new ApiError(
      await parseErrorMessage(
        response,
        'Falha ao atualizar personalização do terreno',
      ),
      response.status,
    );
  }

  return (await response.json()) as LandPlot;
}

export async function fetchMarketplaceListings(
  sort: MarketplaceSort = 'recent',
): Promise<MarketplaceListing[]> {
  const response = await fetch(
    `${API_BASE_URL}/api/marketplace/listings?sort=${encodeURIComponent(sort)}`,
  );
  if (!response.ok) {
    throw new ApiError(
      'Falha ao carregar ofertas do mercado',
      response.status,
    );
  }
  return (await response.json()) as MarketplaceListing[];
}

export async function createListing(
  h3Index: string,
  price: string,
  token: string,
): Promise<MarketplaceListing> {
  const response = await fetch(`${API_BASE_URL}/api/marketplace/listings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ h3Index, price }),
  });

  if (!response.ok) {
    throw new ApiError(
      await parseErrorMessage(response, 'Falha ao anunciar terreno'),
      response.status,
    );
  }

  return (await response.json()) as MarketplaceListing;
}

export async function cancelListing(
  h3Index: string,
  token: string,
): Promise<void> {
  const response = await fetch(
    `${API_BASE_URL}/api/marketplace/listings/${encodeURIComponent(h3Index)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );

  if (!response.ok) {
    throw new ApiError(
      await parseErrorMessage(response, 'Falha ao cancelar anúncio'),
      response.status,
    );
  }
}

export async function buyListing(
  h3Index: string,
  token: string,
): Promise<BuyListingResponse> {
  const response = await fetch(
    `${API_BASE_URL}/api/marketplace/listings/${encodeURIComponent(h3Index)}/buy`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );

  if (!response.ok) {
    throw new ApiError(
      await parseErrorMessage(response, 'Falha ao comprar terreno no mercado'),
      response.status,
    );
  }

  return (await response.json()) as BuyListingResponse;
}

export async function fetchCuratedPlots(): Promise<CuratedPlotItem[]> {
  const response = await fetch(`${API_BASE_URL}/api/plots/curated`);
  if (!response.ok) {
    throw new ApiError(
      'Falha ao carregar recomendações do planeta',
      response.status,
    );
  }
  return (await response.json()) as CuratedPlotItem[];
}

export async function fetchPlotAnalytics(
  h3Index: string,
): Promise<PlotNeighborhoodAnalytics> {
  const response = await fetch(
    `${API_BASE_URL}/api/plots/${encodeURIComponent(h3Index)}/analytics`,
  );
  if (!response.ok) {
    throw new ApiError(
      await parseErrorMessage(response, 'Falha ao carregar análise do lote'),
      response.status,
    );
  }
  return (await response.json()) as PlotNeighborhoodAnalytics;
}

export async function fetchProStrategyOverview(): Promise<ProStrategyOverview> {
  const response = await fetch(`${API_BASE_URL}/api/planet/pro-strategy`);
  if (!response.ok) {
    throw new ApiError(
      await parseErrorMessage(response, 'Falha ao carregar painel estratégico'),
      response.status,
    );
  }
  return (await response.json()) as ProStrategyOverview;
}

export async function fetchExchangeRates(): Promise<ExchangeRatesSnapshot> {
  const response = await fetch(`${API_BASE_URL}/api/rates`);
  if (!response.ok) {
    throw new ApiError(
      'Falha ao carregar cotações de câmbio',
      response.status,
    );
  }
  return (await response.json()) as ExchangeRatesSnapshot;
}

export async function createPaymentQuote(
  input: {
    h3Index: string;
    paymentMethod: PaymentMethod;
    payCurrency: SupportedCurrency;
  },
  token: string,
): Promise<CheckoutQuote> {
  const response = await fetch(`${API_BASE_URL}/api/payments/quote`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new ApiError(
      await parseErrorMessage(response, 'Falha ao gerar cotação'),
      response.status,
    );
  }
  return (await response.json()) as CheckoutQuote;
}

export async function confirmBetaPayment(
  quoteId: string,
  token: string,
): Promise<BuyListingResponse> {
  const response = await fetch(`${API_BASE_URL}/api/payments/confirm-beta`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ quoteId }),
  });
  if (!response.ok) {
    throw new ApiError(
      await parseErrorMessage(response, 'Falha ao confirmar pagamento'),
      response.status,
    );
  }
  return (await response.json()) as BuyListingResponse;
}
