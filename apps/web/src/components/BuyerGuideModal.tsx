import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  getPhase1MacroCells,
  type CuratedPlotItem,
  type PlanetStats,
} from '@virtual-planet/shared';
import { useCurrency } from '../contexts/CurrencyContext';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import {
  fetchCuratedPlots,
  fetchProStrategyOverview,
} from '../services/plotsApi';

export type GuideTab = 'value' | 'areas' | 'choose' | 'how';

interface BuyerGuideModalProps {
  isOpen: boolean;
  initialTab?: GuideTab;
  planetStats: PlanetStats | null;
  onClose: () => void;
  onSelectPlot: (h3Index: string) => void;
  onSelectSector: (macroCell: string) => void;
}

export function BuyerGuideModal({
  isOpen,
  initialTab = 'value',
  planetStats,
  onClose,
  onSelectPlot,
  onSelectSector,
}: BuyerGuideModalProps) {
  const [activeTab, setActiveTab] = useState<GuideTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);
  const { formatPrice } = useCurrency();
  const { isExplore, setMode } = useExperienceMode();

  const curatedQuery = useQuery({
    queryKey: ['plots-curated'],
    queryFn: fetchCuratedPlots,
    enabled: isOpen,
    staleTime: 20_000,
  });

  const proStrategyQuery = useQuery({
    queryKey: ['planet-pro-strategy'],
    queryFn: fetchProStrategyOverview,
    enabled: isOpen,
    staleTime: 20_000,
  });

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const curatedList = curatedQuery.data ?? [];
  const byCategory = (cat: CuratedPlotItem['category']) =>
    curatedList.find((item) => item.category === cat) ?? null;

  const maisAcessivel = byCategory('maisAcessivel') ?? curatedList[0] ?? null;
  const destaque = byCategory('destaque') ?? curatedList[0] ?? null;
  const raroDisponivel =
    byCategory('raroDisponivel') ??
    byCategory('aVendaAgora') ??
    destaque;
  const hotSector = proStrategyQuery.data?.hotSectors?.[0] ?? null;

  const phase1Total = planetStats?.phase1Total ?? 0;
  const phase1Sold = planetStats?.phase1Sold ?? 0;
  const scarcityPct = planetStats?.scarcityPercentage ?? 0;

  const handleGoToPlot = (h3Index: string) => {
    onClose();
    onSelectPlot(h3Index);
  };

  const handleGoToSector = (macroCell: string) => {
    onClose();
    onSelectSector(macroCell);
  };

  const handleFallbackExplore = () => {
    const firstMacro = getPhase1MacroCells()[0];
    onClose();
    if (firstMacro) onSelectSector(firstMacro);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guia Estratégico e Dicas de Compra"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 md:items-center md:p-4"
    >
      <div className="flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-400/[0.18] bg-[#050816] text-slate-100 shadow-2xl md:max-h-[86vh] md:max-w-2xl md:rounded-2xl">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-[#0B1120]/90 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#22D3EE]/30 bg-[#22D3EE]/10 text-[#22D3EE]">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.8"
                stroke="currentColor"
                className="h-4 w-4"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 18v-5.25m0 0a6.01 6.01 0 0 0 1.5-.189m-1.5.189a6.01 6.01 0 0 1-1.5-.189m3.75 7.478a12.06 12.06 0 0 1-4.5 0m3.75 2.383a14.406 14.406 0 0 1-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 1 0-7.517 0c.85.493 1.509 1.333 1.509 2.316V18"
                />
              </svg>
            </span>
            <div>
              <h2 className="text-sm font-bold text-white sm:text-base">
                Guia Estratégico de Compra
              </h2>
              <p className="text-[11px] text-slate-400">
                Critérios objetivos para escolher seu território na Fase 1
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar guia"
            className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 transition hover:text-white"
          >
            ✕
          </button>
        </div>

        {/* Navegação em 4 abas */}
        <div className="grid grid-cols-2 gap-1 border-b border-slate-800 bg-[#0B1120]/60 p-2 sm:grid-cols-4">
          {(
            [
              { id: 'value', label: 'Como valoriza' },
              { id: 'areas', label: 'Áreas de Destaque' },
              { id: 'choose', label: 'Qual escolher' },
              { id: 'how', label: 'Como comprar' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[36px] rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                activeTab === tab.id
                  ? 'bg-[#22D3EE] text-[#050816]'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Conteúdo com scroll interno */}
        <div className="flex-1 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {activeTab === 'value' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-400/[0.18] bg-[#0B1120]/90 p-4">
                  <div className="flex items-center gap-2 text-[#22D3EE]">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 2.5 20.5 7.4v9.2L12 21.5 3.5 16.6V7.4L12 2.5Z" />
                    </svg>
                    <h3 className="text-xs font-bold text-white">
                      Território Finito (Grade H3)
                    </h3>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    Cada cidade/lote possui um código geodésico Uber H3 único e
                    não pode ser duplicado nem sobreposto no mapa.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-400/[0.18] bg-[#0B1120]/90 p-4">
                  <div className="flex items-center gap-2 text-[#22D3EE]">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 6v6l4 2" />
                      <circle cx="12" cy="12" r="9" />
                    </svg>
                    <h3 className="text-xs font-bold text-white">
                      Escassez por Fases
                    </h3>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    Quando os lotes iniciais da Fase 1 acabam, novos compradores
                    só entram negociando com quem já possui terreno.
                  </p>
                  <div className="mt-2.5 rounded-lg border border-slate-800 bg-slate-950/70 p-2">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-slate-400">Fase 1 — Gênesis</span>
                      <span className="font-mono font-semibold tabular-nums text-[#22D3EE]">
                        {planetStats
                          ? `${phase1Sold.toLocaleString('pt-BR')} / ${phase1Total.toLocaleString('pt-BR')} (${scarcityPct.toFixed(1)}%)`
                          : 'Carregando...'}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-[#22D3EE]"
                        style={{
                          width: `${Math.min(100, Math.max(scarcityPct, 2))}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-400/[0.18] bg-[#0B1120]/90 p-4">
                  <div className="flex items-center gap-2 text-[#22D3EE]">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="9" cy="7" r="4" />
                      <path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2" />
                      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                      <path d="M21 21v-2a4 4 0 0 0-3-3.85" />
                    </svg>
                    <h3 className="text-xs font-bold text-white">
                      Efeito Vizinhança (Adensamento)
                    </h3>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    Áreas onde mais pessoas compram e formam blocos vizinhos
                    ganham destaque visual no mapa e tendem a concentrar maior
                    procura.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-400/[0.18] bg-[#0B1120]/90 p-4">
                  <div className="flex items-center gap-2 text-[#22D3EE]">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M3 3v18h18" />
                      <path d="m19 9-5 5-4-4-3 3" />
                    </svg>
                    <h3 className="text-xs font-bold text-white">
                      Mercado Secundário Livre
                    </h3>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    O dono define o preço de revenda na hora que quiser, com
                    transparência total de preço piso e histórico de transações.
                  </p>
                </div>
              </div>

              <p className="rounded-xl border border-slate-800 bg-[#0B1120]/70 px-4 py-3 text-[11px] leading-relaxed text-slate-400">
                Os preços de revenda no mercado secundário são livres e variam
                conforme oferta, demanda e atividade da comunidade — não há
                promessa de rentabilidade fixa.
              </p>
            </div>
          )}

          {activeTab === 'areas' && (
            <div className="space-y-4">
              <div className="space-y-2.5">
                {[
                  {
                    title: 'Regiões icônicas e litorais',
                    desc: 'Lotes próximos a capitais e costas conhecidas são naturalmente os mais buscados no mapa.',
                  },
                  {
                    title: 'Fronteiras de clusters ativos',
                    desc: 'Comprar ao lado de terrenos já ocupados (2+ vizinhos) posiciona o lote em zonas aquecidas.',
                  },
                  {
                    title: 'Raridade ainda no valor inicial',
                    desc: 'Lotes RARE e EPIC da Fase 1 têm oferta muito menor que lotes COMMON.',
                  },
                  {
                    title: 'Oportunidades abaixo do piso',
                    desc: 'No mercado secundário, anúncios próximos ou abaixo do floor price da mesma raridade oferecem melhor ponto de entrada.',
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="flex items-start gap-3 rounded-xl border border-slate-400/[0.18] bg-[#0B1120]/90 p-3.5"
                  >
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300">
                      ✓
                    </span>
                    <div>
                      <h3 className="text-xs font-bold text-white">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-xs text-slate-300">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Card dinâmico ao vivo: Setor #1 */}
              <div className="rounded-xl border border-[#22D3EE]/30 bg-[#0B1120] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#22D3EE]">
                      Setor #1 ao vivo · Maior Ocupação
                    </span>
                    <h3 className="mt-0.5 text-sm font-bold text-white">
                      {proStrategyQuery.isLoading
                        ? 'Consultando setores ativos...'
                        : hotSector
                          ? hotSector.locationName
                          : 'Fase 1 — Setor Gênesis'}
                    </h3>
                    {hotSector && (
                      <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-300">
                        {hotSector.occupationPercent.toFixed(1)}% ocupado ·{' '}
                        {hotSector.soldCount}/{hotSector.totalPhase1} lotes
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      hotSector
                        ? handleGoToSector(hotSector.macroCell)
                        : handleFallbackExplore()
                    }
                    className="min-h-[38px] rounded-xl bg-[#22D3EE] px-4 py-2 text-xs font-bold text-[#050816] transition hover:bg-cyan-300"
                  >
                    Voar para o setor mais aquecido
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'choose' && (
            <div className="space-y-3">
              {/* Perfil 1: Entrada Acessível */}
              <div className="rounded-xl border border-slate-400/[0.18] bg-[#0B1120]/90 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                      Entrada Acessível · Ideal para começar
                    </span>
                    <h3 className="mt-1.5 text-sm font-bold text-white">
                      {maisAcessivel
                        ? maisAcessivel.locationName
                        : 'Lote acessível na Fase 1'}
                    </h3>
                    <p className="mt-1 text-xs text-slate-300">
                      Menor preço base da Fase 1 para conquistar seu primeiro
                      território e aprender a dinâmica perto de áreas ativas.
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-base font-bold tabular-nums text-white">
                      {maisAcessivel ? formatPrice(maisAcessivel.price) : '—'}
                    </p>
                    <button
                      type="button"
                      disabled={!maisAcessivel}
                      onClick={() =>
                        maisAcessivel
                          ? handleGoToPlot(maisAcessivel.h3Index)
                          : handleFallbackExplore()
                      }
                      className="mt-2 min-h-[34px] rounded-lg bg-[#22D3EE] px-3 py-1.5 text-xs font-bold text-[#050816] hover:bg-cyan-300 disabled:opacity-50"
                    >
                      Ver este lote no globo
                    </button>
                  </div>
                </div>
              </div>

              {/* Perfil 2: Estratégia de Vizinhança / Bloco */}
              <div className="rounded-xl border border-slate-400/[0.18] bg-[#0B1120]/90 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-300">
                      Estratégia de Vizinhança / Bloco
                    </span>
                    <h3 className="mt-1.5 text-sm font-bold text-white">
                      {hotSector
                        ? hotSector.locationName
                        : destaque
                          ? destaque.locationName
                          : 'Setor em expansão'}
                    </h3>
                    <p className="mt-1 text-xs text-slate-300">
                      Direciona para o setor com maior atividade para você
                      identificar vizinhos livres ao redor e formar blocos.
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-xs font-semibold tabular-nums text-amber-300">
                      {hotSector
                        ? `${hotSector.occupationPercent.toFixed(1)}% ocupado`
                        : destaque
                          ? formatPrice(destaque.price)
                          : '—'}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        hotSector
                          ? handleGoToSector(hotSector.macroCell)
                          : destaque
                            ? handleGoToPlot(destaque.h3Index)
                            : handleFallbackExplore()
                      }
                      className="mt-2 min-h-[34px] rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                    >
                      Explorar área aquecida
                    </button>
                  </div>
                </div>
              </div>

              {/* Perfil 3: Escassez Máxima */}
              <div className="rounded-xl border border-slate-400/[0.18] bg-[#0B1120]/90 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <span className="rounded-full bg-fuchsia-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-fuchsia-300">
                      Escassez Máxima · Raro / Épico
                    </span>
                    <h3 className="mt-1.5 text-sm font-bold text-white">
                      {raroDisponivel
                        ? raroDisponivel.locationName
                        : 'Lote Raro / Épico'}
                    </h3>
                    <p className="mt-1 text-xs text-slate-300">
                      Foco nos lotes com menor oferta natural (costas, picos ou
                      pentágonos geodésicos) disponíveis na Fase 1.
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-base font-bold tabular-nums text-white">
                      {raroDisponivel ? formatPrice(raroDisponivel.price) : '—'}
                    </p>
                    <button
                      type="button"
                      disabled={!raroDisponivel}
                      onClick={() =>
                        raroDisponivel
                          ? handleGoToPlot(raroDisponivel.h3Index)
                          : handleFallbackExplore()
                      }
                      className="mt-2 min-h-[34px] rounded-lg border border-fuchsia-400/40 bg-fuchsia-500/15 px-3 py-1.5 text-xs font-bold text-fuchsia-200 hover:bg-fuchsia-500/25 disabled:opacity-50"
                    >
                      Ir para lote raro
                    </button>
                  </div>
                </div>
              </div>

              {isExplore && (
                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('pro');
                      onClose();
                    }}
                    className="text-xs font-medium text-cyan-300 underline decoration-cyan-500/40 underline-offset-2 hover:text-cyan-200"
                  >
                    Quer ver gráficos e vizinhos? Ativar Modo Pro
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === 'how' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  {
                    step: '1',
                    title: 'Encontre no Globo',
                    desc: 'Navegue dando zoom até a escala de cidade ou use os atalhos de descoberta.',
                  },
                  {
                    step: '2',
                    title: 'Escolha sua Moeda',
                    desc: 'Visualize os valores em BRL (R$), USD, EUR, GBP, USDC ou ETH pelo seletor do topo.',
                  },
                  {
                    step: '3',
                    title: 'Finalize no Checkout',
                    desc: 'Confirme em segundos via Pix (Beta), Cartão, Cripto ou Saldo da Conta, com cotação travada por 3 minutos.',
                  },
                  {
                    step: '4',
                    title: 'Personalize ou Negocie',
                    desc: 'Dê nome e cor ao seu terreno para aparecer no mapa ou anuncie no Marketplace quando desejar.',
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="rounded-xl border border-slate-400/[0.18] bg-[#0B1120]/90 p-4"
                  >
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#22D3EE]/15 font-mono text-xs font-bold text-[#22D3EE]">
                      {item.step}
                    </span>
                    <h3 className="mt-2 text-xs font-bold text-white">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">
                      {item.desc}
                    </p>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  destaque
                    ? handleGoToPlot(destaque.h3Index)
                    : handleFallbackExplore()
                }
                className="min-h-[46px] w-full rounded-xl bg-[#22D3EE] px-5 py-3 text-sm font-bold text-[#050816] transition hover:bg-cyan-300"
              >
                Ir para um lote disponível agora
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
