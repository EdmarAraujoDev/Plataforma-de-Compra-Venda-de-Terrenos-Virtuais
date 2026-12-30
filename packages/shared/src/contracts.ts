export const PLANET_LAND_ADDRESS =
  '0x0000000000000000000000000000000000000000' as `0x${string}`;

export const PLANET_LAND_ADDRESSES: Record<number, `0x${string}`> = {
  84532: PLANET_LAND_ADDRESS,
  31337: '0x5FbDB2315678afecb367f032d93F642f64180aa3',
};

export function getPlanetLandAddress(chainId: number): `0x${string}` {
  return PLANET_LAND_ADDRESSES[chainId] ?? PLANET_LAND_ADDRESS;
}

export function h3IndexToUint64(h3Index: string): bigint {
  return BigInt(`0x${h3Index}`);
}

export const PLANET_LAND_ABI = [
  {
    type: 'function',
    name: 'mintPrice',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'mintPlot',
    stateMutability: 'payable',
    inputs: [{ name: 'h3Id', type: 'uint64' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'event',
    name: 'PlotMinted',
    anonymous: false,
    inputs: [
      { name: 'buyer', type: 'address', indexed: true },
      { name: 'tokenId', type: 'uint256', indexed: true },
      { name: 'h3Id', type: 'uint64', indexed: true },
      { name: 'price', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'error',
    name: 'PlotAlreadyMinted',
    inputs: [{ name: 'h3Id', type: 'uint64' }],
  },
  {
    type: 'error',
    name: 'InsufficientPayment',
    inputs: [
      { name: 'sent', type: 'uint256' },
      { name: 'required', type: 'uint256' },
    ],
  },
] as const;
