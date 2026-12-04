import type { CSSProperties } from "react";
import type { IdDaOcasiao } from "@/lib/home/entradaDoDia";

// As ilustrações da abertura do dia (04/12/2026, FUN-1066): uma cena por
// estação e por data do escritório, em SVG próprio, desenhada para o fundo azul
// da abertura. O traço é `currentColor` (o branco do `text-on-brand`); as cores
// vêm dos tokens `--c41-ilustracao-*` de `globals.css`, iguais nos dois temas.
//
// Para acrescentar uma data: um id novo em `IdDaOcasiao` e a regra em
// `ocasiaoDoDia` (src/lib/home/entradaDoDia.ts), uma cena aqui e o ícone dela
// em `ICONE_DA_OCASIAO` (CartaoDoDia.tsx). Decorativas: o texto da abertura diz
// o que é o dia.

type Tinta = "amarelo" | "laranja" | "vermelho" | "verde" | "rosa" | "gelo";

const tinta = (t: Tinta): CSSProperties => ({ fill: `var(--c41-ilustracao-${t})` });
const traco = (t: Tinta): CSSProperties => ({ stroke: `var(--c41-ilustracao-${t})` });

const CORES: Tinta[] = ["amarelo", "vermelho", "verde"];

/** Uma fileira de lâmpadas num fio: o fechamento do ano e o Natal. */
/** Um ponto da curva quadrática de `a` a `b` com controle `c`, em `t` (0–1). */
function naCurva(a: number[], c: number[], b: number[], t: number): [number, number] {
  const u = 1 - t;
  return [u * u * a[0]! + 2 * u * t * c[0]! + t * t * b[0]!, u * u * a[1]! + 2 * u * t * c[1]! + t * t * b[1]!];
}

/** Uma fileira de lâmpadas penduradas num fio: o fechamento do ano. */
function Luzes() {
  // O fio em duas curvas (a segunda espelha o controle da primeira, como o `T` do SVG).
  const trechos: [number[], number[], number[]][] = [
    [[0, 24], [60, 76], [120, 60]],
    [[120, 60], [180, 44], [240, 28]],
  ];
  const lampadas = trechos.flatMap(([a, c, b]) => [0.2, 0.5, 0.8].map((t) => naCurva(a, c, b, t)));
  return (
    <g>
      <path d="M0 24 Q60 76 120 60 T240 28" fill="none" stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.5} />
      {lampadas.map(([x, y], i) => (
        <g key={i}>
          <rect x={x - 2.5} y={y} width={5} height={5} rx={1} fill="currentColor" fillOpacity={0.7} />
          <circle cx={x} cy={y + 11} r={6.5} style={tinta(CORES[i % 3]!)} />
        </g>
      ))}
    </g>
  );
}

function Folha({ x, y, giro, cor }: { x: number; y: number; giro: number; cor: Tinta }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${giro})`}>
      <path d="M0 -14 C10 -7 10 7 0 14 C-10 7 -10 -7 0 -14 Z" style={tinta(cor)} />
      <path d="M0 -12 L0 16" stroke="currentColor" strokeOpacity={0.5} strokeWidth={1.2} />
    </g>
  );
}

function Floco({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g transform={`translate(${x} ${y})`} stroke="currentColor" strokeWidth={1.4} strokeLinecap="round">
      {[0, 60, 120].map((g) => (
        <line key={g} x1={0} y1={-r} x2={0} y2={r} transform={`rotate(${g})`} />
      ))}
    </g>
  );
}

function Flor({ x, y, cor, haste }: { x: number; y: number; cor: Tinta; haste: number }) {
  return (
    <g>
      <line x1={x} y1={y} x2={x} y2={y + haste} strokeWidth={2} style={traco("verde")} />
      {[0, 72, 144, 216, 288].map((g) => (
        <circle key={g} cx={x} cy={y - 7} r={5} transform={`rotate(${g} ${x} ${y})`} style={tinta(cor)} />
      ))}
      <circle cx={x} cy={y} r={3.5} style={tinta("amarelo")} />
    </g>
  );
}

function Estouro({ x, y, r, cor }: { x: number; y: number; r: number; cor: Tinta }) {
  return (
    <g transform={`translate(${x} ${y})`} strokeWidth={2} strokeLinecap="round" style={traco(cor)}>
      {Array.from({ length: 10 }, (_, i) => i * 36).map((g) => (
        <line key={g} x1={0} y1={-r * 0.35} x2={0} y2={-r} transform={`rotate(${g})`} />
      ))}
    </g>
  );
}

const CENAS: Record<IdDaOcasiao, React.ReactNode> = {
  verao: (
    <g>
      <g strokeWidth={3} strokeLinecap="round" style={traco("amarelo")}>
        {Array.from({ length: 12 }, (_, i) => i * 30).map((g) => (
          <line key={g} x1={120} y1={14} x2={120} y2={6} transform={`rotate(${g} 120 50)`} />
        ))}
      </g>
      <circle cx={120} cy={50} r={24} style={tinta("amarelo")} />
      <path d="M20 96 Q50 86 80 96 T140 96 T200 96 T260 96" fill="none" stroke="currentColor" strokeOpacity={0.7} strokeWidth={2} />
      <path d="M0 108 Q30 98 60 108 T120 108 T180 108 T240 108" fill="none" stroke="currentColor" strokeOpacity={0.45} strokeWidth={2} />
    </g>
  ),
  outono: (
    <g>
      <Folha x={60} y={36} giro={-30} cor="laranja" />
      <Folha x={104} y={64} giro={20} cor="vermelho" />
      <Folha x={150} y={30} giro={50} cor="amarelo" />
      <Folha x={188} y={70} giro={-15} cor="laranja" />
      <Folha x={36} y={82} giro={70} cor="amarelo" />
      <line x1={10} y1={106} x2={230} y2={106} stroke="currentColor" strokeOpacity={0.45} strokeWidth={2} strokeLinecap="round" />
    </g>
  ),
  inverno: (
    <g>
      <path d="M0 112 L62 52 L104 92 L150 40 L240 112 Z" fill="currentColor" fillOpacity={0.22} />
      <path d="M62 52 L74 64 L66 66 L56 58 Z M150 40 L166 56 L156 58 L142 48 Z" style={tinta("gelo")} />
      <Floco x={40} y={26} r={7} />
      <Floco x={110} y={18} r={5} />
      <Floco x={196} y={26} r={8} />
      <Floco x={214} y={70} r={5} />
    </g>
  ),
  primavera: (
    <g>
      <Flor x={56} y={58} cor="rosa" haste={50} />
      <Flor x={100} y={42} cor="amarelo" haste={66} />
      <Flor x={144} y={62} cor="rosa" haste={46} />
      <Flor x={186} y={48} cor="vermelho" haste={60} />
      <line x1={10} y1={108} x2={230} y2={108} strokeWidth={2} strokeLinecap="round" style={traco("verde")} />
    </g>
  ),
  carnaval: (
    <g>
      <path d="M10 30 C40 0 60 60 90 30 S140 0 170 30 S220 60 236 24" fill="none" strokeWidth={2.5} strokeLinecap="round" style={traco("amarelo")} />
      <path d="M4 80 C40 50 70 110 110 80 S170 50 236 84" fill="none" strokeWidth={2.5} strokeLinecap="round" style={traco("rosa")} />
      {[
        [30, 56, "verde"], [64, 92, "amarelo"], [98, 50, "vermelho"], [132, 100, "verde"], [160, 58, "rosa"], [196, 96, "amarelo"], [214, 52, "verde"], [46, 108, "rosa"],
      ].map(([x, y, cor], i) =>
        i % 2 ? (
          <rect key={i} x={Number(x) - 4} y={Number(y) - 4} width={8} height={8} rx={1.5} transform={`rotate(${i * 25} ${x} ${y})`} style={tinta(cor as Tinta)} />
        ) : (
          <circle key={i} cx={Number(x)} cy={Number(y)} r={4.5} style={tinta(cor as Tinta)} />
        ),
      )}
    </g>
  ),
  "festa-junina": (
    <g>
      <path d="M0 14 Q120 46 240 14" fill="none" stroke="currentColor" strokeOpacity={0.6} strokeWidth={1.5} />
      {[16, 44, 72, 100, 128, 156, 184, 212].map((x, i) => {
        const y = 14 + 32 * (1 - ((x - 120) / 120) ** 2) * 0.5;
        return <path key={x} d={`M${x - 10} ${y} L${x + 10} ${y} L${x} ${y + 18} Z`} style={tinta(CORES[i % 3]!)} />;
      })}
      <path d="M100 112 L140 98 M100 98 L140 112" stroke="currentColor" strokeOpacity={0.7} strokeWidth={4} strokeLinecap="round" />
      <path d="M120 60 C132 76 136 86 120 100 C104 86 108 76 120 60 Z" style={tinta("laranja")} />
      <path d="M120 76 C127 86 128 92 120 100 C112 92 113 86 120 76 Z" style={tinta("amarelo")} />
    </g>
  ),
  vespera: (
    <g>
      <path d="M0 112 Q60 70 120 96 T240 84 L240 120 L0 120 Z" fill="currentColor" fillOpacity={0.2} />
      <circle cx={196} cy={34} r={14} style={tinta("amarelo")} />
      <line x1={92} y1={30} x2={92} y2={100} stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
      <path d="M94 32 L136 42 L94 56 Z" style={tinta("verde")} />
    </g>
  ),
  fechamento: <Luzes />,
  natal: (
    <g>
      <path d="M120 22 L146 56 L94 56 Z M120 40 L154 80 L86 80 Z M120 60 L160 104 L80 104 Z" style={tinta("verde")} />
      <rect x={114} y={104} width={12} height={10} rx={2} fill="currentColor" fillOpacity={0.6} />
      <path d="M120 8 L123 15 L130 15 L124.5 19.5 L126.5 26.5 L120 22.5 L113.5 26.5 L115.5 19.5 L110 15 L117 15 Z" style={tinta("amarelo")} />
      {[[110, 50, "vermelho"], [132, 70, "amarelo"], [102, 76, "rosa"], [140, 96, "vermelho"], [108, 98, "amarelo"], [126, 46, "rosa"]].map(([x, y, cor]) => (
        <circle key={`${x}-${y}`} cx={Number(x)} cy={Number(y)} r={3.5} style={tinta(cor as Tinta)} />
      ))}
      {[[40, 30], [64, 70], [190, 36], [206, 84], [30, 100], [220, 108]].map(([x, y]) => (
        <circle key={`n-${x}-${y}`} cx={x} cy={y} r={2.5} fill="currentColor" fillOpacity={0.85} />
      ))}
    </g>
  ),
  "ano-novo": (
    <g>
      <Estouro x={70} y={52} r={30} cor="amarelo" />
      <Estouro x={150} y={36} r={24} cor="rosa" />
      <Estouro x={196} y={78} r={20} cor="verde" />
      {[[30, 96], [110, 100], [124, 74], [228, 30], [20, 30]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={2} fill="currentColor" fillOpacity={0.8} />
      ))}
    </g>
  ),
};

export function IlustracaoDoDia({ ocasiao, className = "" }: { ocasiao: IdDaOcasiao; className?: string }) {
  return (
    <svg viewBox="0 0 240 120" aria-hidden focusable="false" className={className}>
      {CENAS[ocasiao]}
    </svg>
  );
}
