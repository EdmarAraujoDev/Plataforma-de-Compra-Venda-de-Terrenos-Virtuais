import type { LandPlot, PlanetStats } from '@virtual-planet/shared';

const API_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:3001';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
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

export async function fetchPlots(): Promise<LandPlot[]> {
  const response = await fetch(`${API_BASE_URL}/api/plots`);
  if (!response.ok) {
    throw new ApiError('Falha ao carregar lotes do servidor', response.status);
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
    const body = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new ApiError(
      body?.error || 'Falha ao sincronizar mint com o servidor',
      response.status,
    );
  }

  return (await response.json()) as LandPlot;
}

export async function claimBetaPlot(
  h3Index: string,
  ownerAddress: string,
): Promise<LandPlot> {
  const response = await fetch(
    `${API_BASE_URL}/api/plots/${encodeURIComponent(h3Index)}/claim-beta`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ownerAddress }),
    },
  );

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new ApiError(
      body?.error || 'Falha ao reivindicar lote',
      response.status,
    );
  }

  return (await response.json()) as LandPlot;
}
