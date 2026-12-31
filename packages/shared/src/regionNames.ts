import type { LandBiome, LandRarity } from './land.js';

export interface RegionAnchor {
  name: string;
  region: string;
  country: string;
  lat: number;
  lng: number;
  coastal?: boolean;
}

export const REGION_ANCHORS: RegionAnchor[] = [
  // Brasil — Sudeste & Sul
  { name: 'São Paulo', region: 'SP', country: 'BR', lat: -23.5505, lng: -46.6333 },
  { name: 'Rio de Janeiro', region: 'RJ', country: 'BR', lat: -22.9068, lng: -43.1729, coastal: true },
  { name: 'Belo Horizonte', region: 'MG', country: 'BR', lat: -19.9167, lng: -43.9345 },
  { name: 'Vitória', region: 'ES', country: 'BR', lat: -20.3155, lng: -40.3128, coastal: true },
  { name: 'Campinas', region: 'SP', country: 'BR', lat: -22.9099, lng: -47.0626 },
  { name: 'Santos', region: 'SP', country: 'BR', lat: -23.9608, lng: -46.3336, coastal: true },
  { name: 'Ribeirão Preto', region: 'SP', country: 'BR', lat: -21.1775, lng: -47.8103 },
  { name: 'Uberlândia', region: 'MG', country: 'BR', lat: -18.9186, lng: -48.2772 },
  { name: 'Curitiba', region: 'PR', country: 'BR', lat: -25.4284, lng: -49.2733 },
  { name: 'Florianópolis', region: 'SC', country: 'BR', lat: -27.5954, lng: -48.548, coastal: true },
  { name: 'Porto Alegre', region: 'RS', country: 'BR', lat: -30.0346, lng: -51.2177 },
  { name: 'Londrina', region: 'PR', country: 'BR', lat: -23.3045, lng: -51.1696 },
  { name: 'Joinville', region: 'SC', country: 'BR', lat: -26.3045, lng: -48.8487 },
  // Brasil — Centro-Oeste
  { name: 'Brasília', region: 'DF', country: 'BR', lat: -15.7975, lng: -47.8919 },
  { name: 'Goiânia', region: 'GO', country: 'BR', lat: -16.6869, lng: -49.2648 },
  { name: 'Cuiabá', region: 'MT', country: 'BR', lat: -15.6014, lng: -56.0979 },
  { name: 'Campo Grande', region: 'MS', country: 'BR', lat: -20.4697, lng: -54.6201 },
  { name: 'Palmas', region: 'TO', country: 'BR', lat: -10.184, lng: -48.3336 },
  // Brasil — Nordeste
  { name: 'Salvador', region: 'BA', country: 'BR', lat: -12.9714, lng: -38.5014, coastal: true },
  { name: 'Recife', region: 'PE', country: 'BR', lat: -8.0476, lng: -34.877, coastal: true },
  { name: 'Fortaleza', region: 'CE', country: 'BR', lat: -3.7319, lng: -38.5267, coastal: true },
  { name: 'Natal', region: 'RN', country: 'BR', lat: -5.7945, lng: -35.211, coastal: true },
  { name: 'João Pessoa', region: 'PB', country: 'BR', lat: -7.1195, lng: -34.845, coastal: true },
  { name: 'Maceió', region: 'AL', country: 'BR', lat: -9.6498, lng: -35.7089, coastal: true },
  { name: 'Aracaju', region: 'SE', country: 'BR', lat: -10.9472, lng: -37.0731, coastal: true },
  { name: 'São Luís', region: 'MA', country: 'BR', lat: -2.5307, lng: -44.3068, coastal: true },
  { name: 'Teresina', region: 'PI', country: 'BR', lat: -5.0892, lng: -42.8019 },
  { name: 'Porto Seguro', region: 'BA', country: 'BR', lat: -16.4497, lng: -39.0647, coastal: true },
  { name: 'Barreiras', region: 'BA', country: 'BR', lat: -12.1483, lng: -44.9922 },
  // Brasil — Norte
  { name: 'Manaus', region: 'AM', country: 'BR', lat: -3.119, lng: -60.0217 },
  { name: 'Belém', region: 'PA', country: 'BR', lat: -1.4558, lng: -48.4902, coastal: true },
  { name: 'Porto Velho', region: 'RO', country: 'BR', lat: -8.7619, lng: -63.9039 },
  { name: 'Rio Branco', region: 'AC', country: 'BR', lat: -9.9747, lng: -67.8243 },
  { name: 'Macapá', region: 'AP', country: 'BR', lat: 0.0356, lng: -51.0705 },
  { name: 'Boa Vista', region: 'RR', country: 'BR', lat: 2.8235, lng: -60.6758 },
  { name: 'Santarém', region: 'PA', country: 'BR', lat: -2.4426, lng: -54.7082 },
  // América do Sul
  { name: 'Buenos Aires', region: 'BA', country: 'AR', lat: -34.6037, lng: -58.3816, coastal: true },
  { name: 'Córdoba', region: 'CB', country: 'AR', lat: -31.4201, lng: -64.1888 },
  { name: 'Mendoza', region: 'MZ', country: 'AR', lat: -32.8895, lng: -68.8458 },
  { name: 'Montevidéu', region: 'UY', country: 'UY', lat: -34.9011, lng: -56.1645, coastal: true },
  { name: 'Assunção', region: 'PY', country: 'PY', lat: -25.2637, lng: -57.5759 },
  { name: 'Santiago', region: 'RM', country: 'CL', lat: -33.4489, lng: -70.6693 },
  { name: 'Lima', region: 'LM', country: 'PE', lat: -12.0464, lng: -77.0428, coastal: true },
  { name: 'Bogotá', region: 'CO', country: 'CO', lat: 4.711, lng: -74.0721 },
  { name: 'Medellín', region: 'CO', country: 'CO', lat: 6.2442, lng: -75.5812 },
  { name: 'Quito', region: 'EC', country: 'EC', lat: -0.1807, lng: -78.4678 },
  { name: 'La Paz', region: 'BO', country: 'BO', lat: -16.4897, lng: -68.1193 },
  { name: 'Santa Cruz', region: 'BO', country: 'BO', lat: -17.7833, lng: -63.1821 },
  { name: 'Caracas', region: 'VE', country: 'VE', lat: 10.4806, lng: -66.9036 },
  // América do Norte & Central
  { name: 'Nova York', region: 'NY', country: 'US', lat: 40.7128, lng: -74.006, coastal: true },
  { name: 'Miami', region: 'FL', country: 'US', lat: 25.7617, lng: -80.1918, coastal: true },
  { name: 'Los Angeles', region: 'CA', country: 'US', lat: 34.0522, lng: -118.2437, coastal: true },
  { name: 'San Francisco', region: 'CA', country: 'US', lat: 37.7749, lng: -122.4194, coastal: true },
  { name: 'Chicago', region: 'IL', country: 'US', lat: 41.8781, lng: -87.6298 },
  { name: 'Austin', region: 'TX', country: 'US', lat: 30.2672, lng: -97.7431 },
  { name: 'Toronto', region: 'ON', country: 'CA', lat: 43.6532, lng: -79.3832 },
  { name: 'Vancouver', region: 'BC', country: 'CA', lat: 49.2827, lng: -123.1207, coastal: true },
  { name: 'Cidade do México', region: 'CDMX', country: 'MX', lat: 19.4326, lng: -99.1332 },
  { name: 'Cancún', region: 'QR', country: 'MX', lat: 21.1619, lng: -86.8515, coastal: true },
  { name: 'Panamá', region: 'PA', country: 'PA', lat: 8.9824, lng: -79.5199, coastal: true },
  // Europa
  { name: 'Lisboa', region: 'PT', country: 'PT', lat: 38.7223, lng: -9.1393, coastal: true },
  { name: 'Porto', region: 'PT', country: 'PT', lat: 41.1579, lng: -8.6291, coastal: true },
  { name: 'Madri', region: 'ES', country: 'ES', lat: 40.4168, lng: -3.7038 },
  { name: 'Barcelona', region: 'ES', country: 'ES', lat: 41.3874, lng: 2.1686, coastal: true },
  { name: 'Londres', region: 'UK', country: 'GB', lat: 51.5072, lng: -0.1276 },
  { name: 'Paris', region: 'FR', country: 'FR', lat: 48.8566, lng: 2.3522 },
  { name: 'Amsterdã', region: 'NL', country: 'NL', lat: 52.3676, lng: 4.9041 },
  { name: 'Berlim', region: 'DE', country: 'DE', lat: 52.52, lng: 13.405 },
  { name: 'Munique', region: 'DE', country: 'DE', lat: 48.1351, lng: 11.582 },
  { name: 'Zurique', region: 'CH', country: 'CH', lat: 47.3769, lng: 8.5417 },
  { name: 'Milão', region: 'IT', country: 'IT', lat: 45.4642, lng: 9.19 },
  { name: 'Roma', region: 'IT', country: 'IT', lat: 41.9028, lng: 12.4964 },
  { name: 'Atenas', region: 'GR', country: 'GR', lat: 37.9838, lng: 23.7275, coastal: true },
  { name: 'Estocolmo', region: 'SE', country: 'SE', lat: 59.3293, lng: 18.0686, coastal: true },
  { name: 'Varsóvia', region: 'PL', country: 'PL', lat: 52.2297, lng: 21.0122 },
  { name: 'Istambul', region: 'TR', country: 'TR', lat: 41.0082, lng: 28.9784, coastal: true },
  // África & Oriente Médio
  { name: 'Casablanca', region: 'MA', country: 'MA', lat: 33.5731, lng: -7.5898, coastal: true },
  { name: 'Cairo', region: 'EG', country: 'EG', lat: 30.0444, lng: 31.2357 },
  { name: 'Lagos', region: 'NG', country: 'NG', lat: 6.5244, lng: 3.3792, coastal: true },
  { name: 'Nairóbi', region: 'KE', country: 'KE', lat: -1.2921, lng: 36.8219 },
  { name: 'Joanesburgo', region: 'ZA', country: 'ZA', lat: -26.2041, lng: 28.0473 },
  { name: 'Cidade do Cabo', region: 'ZA', country: 'ZA', lat: -33.9249, lng: 18.4241, coastal: true },
  { name: 'Luanda', region: 'AO', country: 'AO', lat: -8.839, lng: 13.2894, coastal: true },
  { name: 'Dubai', region: 'AE', country: 'AE', lat: 25.2048, lng: 55.2708, coastal: true },
  { name: 'Riade', region: 'SA', country: 'SA', lat: 24.7136, lng: 46.6753 },
  { name: 'Tel Aviv', region: 'IL', country: 'IL', lat: 32.0853, lng: 34.7818, coastal: true },
  // Ásia & Oceania
  { name: 'Mumbai', region: 'IN', country: 'IN', lat: 19.076, lng: 72.8777, coastal: true },
  { name: 'Nova Délhi', region: 'IN', country: 'IN', lat: 28.6139, lng: 77.209 },
  { name: 'Bangalore', region: 'IN', country: 'IN', lat: 12.9716, lng: 77.5946 },
  { name: 'Bangkok', region: 'TH', country: 'TH', lat: 13.7563, lng: 100.5018 },
  { name: 'Singapura', region: 'SG', country: 'SG', lat: 1.3521, lng: 103.8198, coastal: true },
  { name: 'Jacarta', region: 'ID', country: 'ID', lat: -6.2088, lng: 106.8456, coastal: true },
  { name: 'Hong Kong', region: 'HK', country: 'HK', lat: 22.3193, lng: 114.1694, coastal: true },
  { name: 'Xangai', region: 'CN', country: 'CN', lat: 31.2304, lng: 121.4737, coastal: true },
  { name: 'Pequim', region: 'CN', country: 'CN', lat: 39.9042, lng: 116.4074 },
  { name: 'Seul', region: 'KR', country: 'KR', lat: 37.5665, lng: 126.978 },
  { name: 'Tóquio', region: 'JP', country: 'JP', lat: 35.6762, lng: 139.6503, coastal: true },
  { name: 'Osaka', region: 'JP', country: 'JP', lat: 34.6937, lng: 135.5023, coastal: true },
  { name: 'Sydney', region: 'NSW', country: 'AU', lat: -33.8688, lng: 151.2093, coastal: true },
  { name: 'Melbourne', region: 'VIC', country: 'AU', lat: -37.8136, lng: 144.9631, coastal: true },
  { name: 'Auckland', region: 'NZ', country: 'NZ', lat: -36.8485, lng: 174.7633, coastal: true },
];

function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function resolvePlotLocationName(
  lat: number,
  lng: number,
  h3Index: string,
): string {
  let closest: RegionAnchor | null = null;
  let minDistKm = Infinity;

  for (const anchor of REGION_ANCHORS) {
    const dist = haversineKm(lat, lng, anchor.lat, anchor.lng);
    if (dist < minDistKm) {
      minDistKm = dist;
      closest = anchor;
    }
  }

  if (closest && minDistKm <= 260) {
    const prefix = closest.coastal ? 'Costa de' : 'Região de';
    return `${prefix} ${closest.name} · ${closest.region}`;
  }

  if (closest && minDistKm <= 750) {
    return `Setor de ${closest.name} · ${closest.country}`;
  }

  const hemi = lat >= 0 ? 'Norte' : 'Sul';
  const shortTag = h3Index.slice(-4).toUpperCase();
  return `Território ${hemi} #${shortTag}`;
}

export function getAccessibleRarityDescription(
  rarity: LandRarity,
  biome: LandBiome,
): string {
  if (biome === 'OCEAN') {
    return 'Área oceânica preservada (não disponível para compra)';
  }
  if (rarity === 'EPIC') {
    return 'Território Épico · Marco geodésico de alta singularidade';
  }
  if (rarity === 'RARE') {
    return 'Território Raro · Relevo ou faixa costeira de menor oferta';
  }
  return 'Território Comum · Lote urbano padrão da malha';
}
