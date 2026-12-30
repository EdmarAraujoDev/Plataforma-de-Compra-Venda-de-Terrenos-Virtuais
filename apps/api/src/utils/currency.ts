const MICRO_SCALE = 1_000_000n;
const DECIMAL_REGEX = /^\d+(?:\.\d{1,6})?$/;

/**
 * Converte uma string decimal (até 6 casas) para micro-unidades BigInt (10^6).
 * Retorna null se o formato for inválido.
 */
export function parseMicroUnits(raw: string | number): bigint | null {
  const normalized = String(raw).trim();
  if (!DECIMAL_REGEX.test(normalized)) {
    return null;
  }

  const [wholePart, fracPart = ''] = normalized.split('.');
  const paddedFrac = fracPart.padEnd(6, '0');
  return BigInt(wholePart) * MICRO_SCALE + BigInt(paddedFrac);
}

/**
 * Formata micro-unidades BigInt (10^6) para string decimal fixa com 6 casas.
 */
export function formatMicroUnits(micro: bigint): string {
  const sign = micro < 0n ? '-' : '';
  const abs = micro < 0n ? -micro : micro;
  const whole = abs / MICRO_SCALE;
  const frac = (abs % MICRO_SCALE).toString().padStart(6, '0');
  return `${sign}${whole}.${frac}`;
}

/**
 * Calcula taxa da plataforma e valor líquido ao vendedor usando BigInt.
 */
export function calculateFeeSplit(
  grossMicro: bigint,
  feeBps: number,
): { platformFeeMicro: bigint; netToSellerMicro: bigint } {
  const platformFeeMicro = (grossMicro * BigInt(feeBps)) / 10_000n;
  const netToSellerMicro = grossMicro - platformFeeMicro;
  return { platformFeeMicro, netToSellerMicro };
}
