import { useState } from 'react';
import type { PlanetStats } from '@virtual-planet/shared';

interface LandingPageProps {
  isVisible: boolean;
  isExiting: boolean;
  planetStats: PlanetStats | null;
  onEnterGlobe: () => void;
}

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'O que acontece quando eu garanto um terreno na Fase 1?',
    answer:
      'Seu território é registrado imediatamente em sua conta com índice geoespacial Uber H3 exclusivo (Resolução 5), garantindo posse única dentro da malha planetária. Você pode nomeá-lo, personalizá-lo visualmente no globo 3D e listá-lo no mercado secundário a qualquer momento.',
  },
  {
    question: 'Por que a Fase 1 — Gênesis tem quantidade limitada de lotes?',
    answer:
      'O globo inteiro possui mais de 2 milhões de hexágonos na Resolução 5, mas apenas um conjunto restrito de macro-setores terrestres foi aberto na Fase 1 para preservar escassez real desde o primeiro dia. As Fases 2 e 3 permanecem bloqueadas e só serão liberadas em etapas futuras.',
  },
  {
    question: 'Preciso saber usar carteira cripto ou entender de blockchain agora?',
    answer:
      'Não. Na versão Beta atual você entra em segundos apenas escolhendo seu apelido, recebe saldo Beta simulado para testar aquisições e revendas sem risco financeiro e navega pelo globo no Modo Explorar com linguagem simples e direta.',
  },
  {
    question: 'Qual a diferença entre o Modo Explorar e o Modo Pro?',
    answer:
      'O Modo Explorar mantém a tela limpa com recomendações guiadas para você descobrir e garantir terrenos sem atrito. O Modo Pro libera o Terminal Estratégico com radar de vizinhança, gráficos de tendência, comparação com preço piso e mapa de calor de demanda — alternando com 1 clique ou pela tecla P.',
  },
];

export function LandingPage({
  isVisible,
  isExiting,
  planetStats,
  onEnterGlobe,
}: LandingPageProps) {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  if (!isVisible) return null;

  const phase1Total = planetStats?.phase1Total ?? 5882;
  const phase1Sold = planetStats?.phase1Sold ?? 0;
  const remainingPlots = Math.max(0, phase1Total - phase1Sold);
  const scarcityPct = planetStats?.scarcityPercentage ?? 0;

  return (
    <div
      className={`fixed inset-0 z-40 overflow-y-auto overflow-x-hidden bg-[linear-gradient(180deg,rgba(5,8,22,0.58)_0%,rgba(5,8,22,0.88)_52%,#050816_82%,#050816_100%)] text-slate-100 transition-opacity duration-300 ${
        isExiting ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Navbar fixa minimalista */}
      <header className="sticky top-0 z-50 border-b border-slate-400/15 bg-[#050816]/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <a
            href="#hero"
            className="flex items-center gap-2.5 text-white transition hover:opacity-90"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#22D3EE]/35 bg-[#22D3EE]/10 text-[#22D3EE]">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="h-4 w-4"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 2.5 20.5 7.4v9.2L12 21.5 3.5 16.6V7.4L12 2.5Z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 8.2 15.6 10.3v4.1L12 16.5l-3.6-2.1v-4.1L12 8.2Z"
                />
              </svg>
            </span>
            <span className="text-sm font-bold tracking-wide">
              Planeta Virtual
            </span>
          </a>

          <nav
            aria-label="Navegação principal"
            className="hidden items-center gap-6 text-xs font-medium text-slate-300 md:flex"
          >
            <a href="#por-que-agora" className="transition hover:text-cyan-300">
              Por que agora
            </a>
            <a href="#seguranca" className="transition hover:text-cyan-300">
              Segurança
            </a>
            <a href="#como-funciona" className="transition hover:text-cyan-300">
              Como funciona
            </a>
            <a href="#duvidas" className="transition hover:text-cyan-300">
              Dúvidas
            </a>
          </nav>

          <button
            type="button"
            onClick={onEnterGlobe}
            className="min-h-[38px] rounded-xl bg-[#22D3EE] px-4 py-2 text-xs font-bold text-[#050816] shadow-[0_0_24px_rgba(34,211,238,0.28)] transition hover:bg-cyan-300"
          >
            Entrar no Planeta
          </button>
        </div>
      </header>

      {/* Hero Full-Screen */}
      <section
        id="hero"
        className="relative mx-auto flex min-h-[calc(100vh-61px)] max-w-6xl flex-col items-center justify-center px-4 py-14 text-center sm:px-6"
      >
        <div className="inline-flex items-center gap-2 rounded-full border border-[#22D3EE]/35 bg-[#0b1120]/90 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-widest text-[#22D3EE] shadow-sm">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#22D3EE]" />
          <span>FASE 1 — GÊNESIS ABERTA</span>
        </div>

        <h1 className="mt-6 max-w-4xl text-3xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">
          Não Deixe Nem Um Centavo no Passado.{' '}
          <span className="bg-[linear-gradient(90deg,#22D3EE_0%,#38BDF8_50%,#A5F3FC_100%)] bg-clip-text text-transparent">
            Seja Dono do Planeta do Futuro.
          </span>
        </h1>

        <p className="mt-5 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
          Um globo terrestre 3D em escala real dividido em hexágonos geodésicos
          únicos. Garanta territórios exclusivos na Fase 1 antes que o mapa seja
          ocupado e construa sua posição no território digital de próxima geração.
        </p>

        <div className="mt-8 flex w-full max-w-md flex-col items-center justify-center gap-3 sm:max-w-none sm:flex-row">
          <button
            type="button"
            onClick={onEnterGlobe}
            className="min-h-[48px] w-full rounded-xl bg-[#22D3EE] px-7 py-3.5 text-sm font-extrabold uppercase tracking-wide text-[#050816] shadow-[0_0_32px_rgba(34,211,238,0.35)] transition hover:bg-cyan-300 sm:w-auto"
          >
            GARANTIR MEU TERRITÓRIO AGORA
          </button>
          <button
            type="button"
            onClick={onEnterGlobe}
            className="min-h-[48px] w-full rounded-xl border border-slate-400/25 bg-[#0B1120]/90 px-6 py-3.5 text-sm font-semibold text-slate-100 transition hover:border-[#22D3EE]/50 hover:text-cyan-300 sm:w-auto"
          >
            Explorar o Globo ao Vivo
          </button>
        </div>

        {/* Barra de escassez ao vivo */}
        <div className="mt-10 w-full max-w-xl rounded-2xl border border-slate-400/20 bg-[#0B1120]/90 p-4 text-left shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-200">
              Escassez ao vivo · Fase 1 — Gênesis
            </span>
            <span className="font-mono font-bold tabular-nums text-[#22D3EE]">
              {planetStats
                ? `${phase1Sold.toLocaleString('pt-BR')} / ${phase1Total.toLocaleString('pt-BR')} lotes (${scarcityPct.toFixed(1)}%)`
                : 'Sincronizando telemetria...'}
            </span>
          </div>
          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-[#22D3EE] transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(scarcityPct, 2))}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>Fases 2 e 3 bloqueadas até o encerramento da Gênesis</span>
            <span className="font-mono tabular-nums text-slate-300">
              {planetStats
                ? `${remainingPlots.toLocaleString('pt-BR')} disponíveis`
                : '—'}
            </span>
          </div>
        </div>
      </section>

      {/* Corpo sólido #050816 abaixo do Hero */}
      <div className="bg-[#050816]">
        {/* Seção: O Mundo Mudou de Endereço + Por Que Alocar Tudo na Fase 1 */}
        <section
          id="por-que-agora"
          className="mx-auto max-w-6xl border-t border-slate-800/80 px-4 py-16 sm:px-6 sm:py-20"
        >
          <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#22D3EE]">
                O Mundo Mudou de Endereço
              </p>
              <h2 className="mt-3 text-2xl font-bold leading-tight text-white sm:text-3xl">
                Por Que Alocar Tudo na Fase 1 — Gênesis
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-300">
                No mundo físico, as localizações mais disputadas foram ocupadas
                há séculos. No Planeta Virtual, a malha geodésica acaba de ser
                aberta — e apenas uma fração controlada do globo está liberada
                para os primeiros fundadores.
              </p>

              <blockquote className="mt-6 rounded-xl border border-[#22D3EE]/25 bg-[#0B1120]/90 p-5 text-sm italic leading-relaxed text-slate-200">
                “Quem chega quando a malha ainda está aberta escolhe as costas,
                os centros urbanos e os hexágonos épicos pelo preço base de
                fundação — antes da formação do mercado secundário.”
              </blockquote>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
              {[
                {
                  title: 'Escassez Matemática',
                  desc: 'Cada hexágono H3 na Resolução 5 é único no globo. A Fase 1 libera apenas macro-setores estratégicos, mantendo Fases 2 e 3 trancadas.',
                },
                {
                  title: 'Vantagem dos Fundadores',
                  desc: 'Acesso direto ao preço primário de lançamento por raridade (Comum, Raro e Épico) e personalização imediata com nome e cor própria.',
                },
                {
                  title: 'Efeito Império',
                  desc: 'Agrupe hexágonos vizinhos para formar clusters territoriais visíveis diretamente sobre o relevo e satélite 3D do planeta.',
                },
                {
                  title: 'Liquidez no Mercado',
                  desc: 'Anuncie seus lotes a qualquer momento no Marketplace Secundário integrado, com histórico público e transparência total.',
                },
              ].map((card) => (
                <article
                  key={card.title}
                  className="rounded-xl border border-slate-400/[0.18] bg-[#0B1120]/90 p-5 transition hover:border-[#22D3EE]/40"
                >
                  <h3 className="text-base font-bold text-white">
                    {card.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    {card.desc}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Seção: Arquitetura de Segurança e Confiança */}
        <section
          id="seguranca"
          className="mx-auto max-w-6xl border-t border-slate-800/80 px-4 py-16 sm:px-6 sm:py-20"
        >
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#22D3EE]">
              Engenharia & Confiabilidade
            </p>
            <h2 className="mt-2 text-2xl font-bold text-white sm:text-3xl">
              Arquitetura de Segurança e Confiança
            </h2>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {[
              {
                title: 'Registro H3 Único',
                desc: 'Cada lote corresponde a uma célula geodésica oficial Uber H3 com polígono espacial validado no PostGIS, impedindo sobreposição ou duplicidade.',
                icon: (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Z"
                  />
                ),
              },
              {
                title: 'Transações Atômicas',
                desc: 'Compras primárias e revendas executam em transações ACID com bloqueio de linha (FOR UPDATE), garantindo consistência absoluta entre saldo e posse.',
                icon: (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z"
                  />
                ),
              },
              {
                title: 'Economia Aberta em Tempo Real',
                desc: 'Volume primário, volume secundário, preço piso por raridade, tesouraria da plataforma e feed global auditável diretamente no Painel Econômico.',
                icon: (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z"
                  />
                ),
              },
              {
                title: 'Controle Total do Proprietário',
                desc: 'Somente o titular autenticado pode personalizar rótulo, descrição, cor no globo 3D ou definir e cancelar anúncios de revenda no mercado.',
                icon: (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z"
                  />
                ),
              },
            ].map((item) => (
              <div
                key={item.title}
                className="flex gap-4 rounded-xl border border-slate-400/[0.18] bg-[#0B1120]/90 p-5"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#22D3EE]/30 bg-[#22D3EE]/10 text-[#22D3EE]">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth="1.7"
                    stroke="currentColor"
                    className="h-5 w-5"
                  >
                    {item.icon}
                  </svg>
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Seção: Como Funciona em 3 Passos */}
        <section
          id="como-funciona"
          className="mx-auto max-w-6xl border-t border-slate-800/80 px-4 py-16 sm:px-6 sm:py-20"
        >
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#22D3EE]">
              Do Espaço à Escala de Cidade
            </p>
            <h2 className="mt-2 text-2xl font-bold text-white sm:text-3xl">
              Como Funciona em 3 Passos
            </h2>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[
              {
                step: '01',
                title: 'Explore no Modo Explorar',
                desc: 'Navegue livremente pelo globo 3D com satélite real e relevo, ou clique nas recomendações guiadas (Destaque, Mais acessível, Raro, À venda) para voar direto até um lote.',
              },
              {
                step: '02',
                title: 'Analise ou Garanta na Hora',
                desc: 'No Modo Explorar você garante o lote em segundos com linguagem simples. Quer dados avançados? Alterne para o Modo Pro (tecla P) e veja radar de vizinhos, piso e tendências.',
              },
              {
                step: '03',
                title: 'Personalize e Negocie',
                desc: 'Dê nome, descrição e cor ao seu território no globo 3D, acompanhe seus lotes em Meus Terrenos ou anuncie no Mercado Secundário quando desejar.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="relative rounded-xl border border-slate-400/[0.18] bg-[#0B1120]/90 p-5"
              >
                <span className="font-mono text-xs font-bold tracking-wider text-[#22D3EE]">
                  PASSO {item.step}
                </span>
                <h3 className="mt-2 text-base font-bold text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Seção: FAQ (Acordeão interativo) */}
        <section
          id="duvidas"
          className="mx-auto max-w-4xl border-t border-slate-800/80 px-4 py-16 sm:px-6 sm:py-20"
        >
          <div className="text-center">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#22D3EE]">
              Perguntas Frequentes
            </p>
            <h2 className="mt-2 text-2xl font-bold text-white sm:text-3xl">
              Dúvidas Sobre a Fase 1 — Gênesis
            </h2>
          </div>

          <div className="mt-8 space-y-2.5">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={item.question}
                  className="overflow-hidden rounded-xl border border-slate-400/[0.18] bg-[#0B1120]/90"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpenFaqIndex((prev) => (prev === idx ? null : idx))
                    }
                    className="flex min-h-[52px] w-full items-center justify-between gap-4 px-5 py-3.5 text-left text-sm font-semibold text-white transition hover:text-cyan-300"
                  >
                    <span>{item.question}</span>
                    <span
                      className={`font-mono text-lg text-[#22D3EE] transition-transform duration-200 ${
                        isOpen ? 'rotate-45' : 'rotate-0'
                      }`}
                    >
                      +
                    </span>
                  </button>
                  <div
                    className={`grid transition-all duration-200 ease-out ${
                      isOpen
                        ? 'grid-rows-[1fr] opacity-100'
                        : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <p className="border-t border-slate-800/80 px-5 py-3.5 text-xs leading-relaxed text-slate-300">
                        {item.answer}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* CTA Final de Urgência */}
        <section className="mx-auto max-w-6xl px-4 pb-20 pt-4 sm:px-6">
          <div className="rounded-2xl border border-[#22D3EE]/30 bg-[radial-gradient(ellipse_at_top,rgba(34,211,238,0.16)_0%,rgba(11,17,32,0.95)_68%)] px-6 py-12 text-center shadow-2xl sm:px-10">
            <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#22D3EE] tabular-nums">
              {planetStats
                ? `RESTAM ${remainingPlots.toLocaleString('pt-BR')} LOTES NA FASE 1 — GÊNESIS`
                : 'FASE 1 — GÊNESIS ABERTA AGORA'}
            </p>
            <h2 className="mx-auto mt-3 max-w-2xl text-2xl font-extrabold text-white sm:text-3xl">
              O Mapa Está Aberto. Escolha Seu Território Antes Que Outra Pessoa
              Chegue Primeiro.
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              Entre agora no globo 3D ao vivo sem recarregamento, explore as
              regiões liberadas e garanta seus primeiros hexágonos.
            </p>
            <button
              type="button"
              onClick={onEnterGlobe}
              className="mt-7 min-h-[50px] w-full max-w-md rounded-xl bg-[#22D3EE] px-7 py-3.5 text-sm font-extrabold uppercase tracking-wide text-[#050816] shadow-[0_0_32px_rgba(34,211,238,0.35)] transition hover:bg-cyan-300"
            >
              ACESSAR O PLANETA E GARANTIR MEUS TERRENOS
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
