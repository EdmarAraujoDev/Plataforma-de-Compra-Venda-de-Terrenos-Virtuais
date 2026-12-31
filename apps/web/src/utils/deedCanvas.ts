import type { LandRarity } from '@virtual-planet/shared';

export interface DeedExportData {
  h3Index: string;
  locationName: string;
  customLabel?: string;
  rarity: LandRarity;
  lat: number;
  lng: number;
  ownerName: string;
  paidDisplay: string;
  anchorUsdDisplay: string;
  registeredAt: string;
}

const RARITY_COLOR: Record<LandRarity, string> = {
  COMMON: '#38BDF8',
  RARE: '#F59E0B',
  EPIC: '#D946EF',
};

function drawHexagon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i - Math.PI / 6;
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export async function renderDeedToPngBlob(
  data: DeedExportData,
): Promise<Blob> {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D não disponível');
  }

  // Fundo espacial #050816
  ctx.fillStyle = '#050816';
  ctx.fillRect(0, 0, width, height);

  // Gradiente radial ciano sutil no topo
  const rad = ctx.createRadialGradient(540, 260, 40, 540, 320, 620);
  rad.addColorStop(0, 'rgba(34, 211, 238, 0.18)');
  rad.addColorStop(0.55, 'rgba(11, 17, 32, 0.65)');
  rad.addColorStop(1, 'rgba(5, 8, 22, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, width, height);

  // Grid hexagonal sutil de fundo
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.lineWidth = 1.5;
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 10; col++) {
      const offsetX = row % 2 === 0 ? 0 : 68;
      drawHexagon(ctx, col * 136 + offsetX, row * 118, 56);
      ctx.stroke();
    }
  }

  // Moldura principal
  ctx.fillStyle = 'rgba(11, 17, 32, 0.92)';
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(56, 56, width - 112, height - 112, 32);
  ctx.fill();
  ctx.stroke();

  // Selo superior
  ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(96, 100, 420, 48, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#22D3EE';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('FUNDADOR · FASE 1 GÊNESIS', 124, 131);

  // Badge de raridade
  const rColor = RARITY_COLOR[data.rarity];
  ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
  ctx.strokeStyle = rColor;
  ctx.beginPath();
  ctx.roundRect(width - 266, 100, 170, 48, 24);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = rColor;
  ctx.textAlign = 'center';
  ctx.fillText(data.rarity, width - 181, 131);
  ctx.textAlign = 'left';

  // Ilustração vetorial do hexágono com anéis orbitais
  const cx = width / 2;
  const cy = 370;

  ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 210, 88, -0.22, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, 175, 72, 0.28, 0, Math.PI * 2);
  ctx.stroke();

  drawHexagon(ctx, cx, cy, 118);
  ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
  ctx.fill();
  ctx.strokeStyle = '#22D3EE';
  ctx.lineWidth = 5;
  ctx.stroke();

  drawHexagon(ctx, cx, cy, 78);
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Título da escritura
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94A3B8';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('ESCRITURA DIGITAL DE TERRITÓRIO', cx, 555);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText(data.customLabel || data.locationName, cx, 616);

  if (data.customLabel) {
    ctx.fillStyle = '#22D3EE';
    ctx.font = '600 26px sans-serif';
    ctx.fillText(data.locationName, cx, 658);
  }

  // Bloco de metadados
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(96, 705, width - 192, 430, 24);
  ctx.fill();
  ctx.stroke();

  const rows: Array<[string, string]> = [
    ['CÓDIGO GEODÉSICO (H3 RES 5)', data.h3Index],
    [
      'COORDENADAS CENTRAIS',
      `Lat ${data.lat.toFixed(4)}, Lng ${data.lng.toFixed(4)}`,
    ],
    ['PROPRIETÁRIO', data.ownerName],
    ['VALOR REGISTRADO', `${data.paidDisplay} (${data.anchorUsdDisplay})`],
    ['DATA DO REGISTRO', data.registeredAt],
  ];

  let y = 768;
  for (const [label, value] of rows) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(label, 136, y);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(value, 136, y + 36);
    y += 80;
  }

  // Rodapé
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = '600 20px sans-serif';
  ctx.fillText(
    'Planeta Virtual · Registro Territorial Fase 1 Gênesis',
    cx,
    1228,
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Falha ao gerar imagem PNG'));
    }, 'image/png');
  });
}
