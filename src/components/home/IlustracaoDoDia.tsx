import type { CSSProperties } from "react";
import type { IdDaOcasiao } from "@/lib/home/entradaDoDia";

// As ilustrações da abertura do dia (04/12/2026, FUN-1066): uma cena por
// estação e por data do escritório, em SVG próprio, desenhada para o fundo azul
// da abertura. O traço é `currentColor` (o branco do `text-on-brand`); as cores
// vêm dos tokens `--c41-ilustracao-*` de `globals.css`, iguais nos dois temas.
//
// Para acrescentar uma data: o id em `IDS_DAS_OCASIOES` e a regra em `REGRAS`
// (src/lib/home/ocasioes.ts, a posição é a prioridade), uma cena aqui e o ícone
// dela em `ICONE_DA_OCASIAO` (CartaoDoDia.tsx). Decorativas: o texto da
// abertura diz o que é o dia.

type Tinta = "amarelo" | "laranja" | "vermelho" | "verde" | "rosa" | "gelo";

const tinta = (t: Tinta): CSSProperties => ({ fill: `var(--c41-ilustracao-${t})` });
const traco = (t: Tinta): CSSProperties => ({ stroke: `var(--c41-ilustracao-${t})` });

const CORES: Tinta[] = ["amarelo", "vermelho", "verde"];

/** O caminho de uma estrela de cinco pontas com centro em (cx, cy). */
function estrela(cx: number, cy: number, r: number): string {
  const pontos = Array.from({ length: 10 }, (_, i) => {
    const raio = i % 2 ? r * 0.45 : r;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    return `${(cx + raio * Math.cos(a)).toFixed(1)} ${(cy + raio * Math.sin(a)).toFixed(1)}`;
  });
  return `M${pontos.join(" L")} Z`;
}

function Coracao({ x, y, s = 1, cor }: { x: number; y: number; s?: number; cor: Tinta }) {
  return <path d="M0 8 C-14 -2 -10 -14 0 -6 C10 -14 14 -2 0 8 Z" transform={`translate(${x} ${y}) scale(${s})`} style={tinta(cor)} />;
}

/** Pontinhos e quadradinhos de confete, como no Carnaval. */
function Confete({ pontos }: { pontos: [number, number, Tinta][] }) {
  return (
    <g>
      {pontos.map(([x, y, cor], i) =>
        i % 2 ? (
          <rect key={i} x={x - 3} y={y - 3} width={6} height={6} rx={1} transform={`rotate(${i * 30} ${x} ${y})`} style={tinta(cor)} />
        ) : (
          <circle key={i} cx={x} cy={y} r={3} style={tinta(cor)} />
        ),
      )}
    </g>
  );
}

function Ovo({ x, y, s, cor }: { x: number; y: number; s: number; cor: Tinta }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 -22 C12 -22 17 -4 17 6 C17 17 9 23 0 23 C-9 23 -17 17 -17 6 C-17 -4 -12 -22 0 -22 Z" style={tinta(cor)} />
      <path d="M-16 0 L-10 -5 L-4 0 L2 -5 L8 0 L14 -5 L16.5 -2" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
      {[-8, 0, 8].map((dx) => (
        <circle key={dx} cx={dx} cy={11} r={2} fill="currentColor" fillOpacity={0.85} />
      ))}
    </g>
  );
}

function Tulipa({ x, y, cor }: { x: number; y: number; cor: Tinta }) {
  return (
    <path
      d="M-10 -2 C-11 -14 -6 -20 -3 -14 L0 -20 L3 -14 C6 -20 11 -14 10 -2 C9 8 -9 8 -10 -2 Z"
      transform={`translate(${x} ${y})`}
      style={tinta(cor)}
    />
  );
}

function Sacola({ x, y, w, h, cor }: { x: number; y: number; w: number; h: number; cor: Tinta }) {
  return (
    <g>
      <path d={`M${x + w * 0.3} ${y} C${x + w * 0.3} ${y - 18} ${x + w * 0.7} ${y - 18} ${x + w * 0.7} ${y}`} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" />
      <path d={`M${x} ${y} L${x + w} ${y} L${x + w - 3} ${y + h} L${x + 3} ${y + h} Z`} style={tinta(cor)} />
    </g>
  );
}

function Balao({ x, y, cor }: { x: number; y: number; cor: Tinta }) {
  return (
    <g>
      <path d={`M${x} ${y + 16} C${x - 4} ${y + 34} ${x + 8} ${y + 46} ${x + 2} ${y + 64}`} fill="none" stroke="currentColor" strokeOpacity={0.6} strokeWidth={1.2} />
      <ellipse cx={x} cy={y} rx={12} ry={15} style={tinta(cor)} />
      <path d={`M${x - 3} ${y + 17} L${x + 3} ${y + 17} L${x} ${y + 13} Z`} style={tinta(cor)} />
    </g>
  );
}

function Grao({ x, y, giro }: { x: number; y: number; giro: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${giro})`}>
      <ellipse rx={8} ry={5.5} style={tinta("laranja")} />
      <path d="M-6 0 C-2 -3 2 3 6 0" fill="none" stroke="currentColor" strokeOpacity={0.7} strokeWidth={1.2} />
    </g>
  );
}

function Nota({ x, y, giro }: { x: number; y: number; giro: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${giro})`}>
      <rect x={-32} y={-16} width={64} height={32} rx={3} style={tinta("verde")} />
      <rect x={-27} y={-11} width={54} height={22} rx={2} fill="none" stroke="currentColor" strokeOpacity={0.7} strokeWidth={1.2} />
      <circle r={7} fill="none" stroke="currentColor" strokeWidth={1.5} />
    </g>
  );
}

/** Uma pilha de moedas, de baixo (`y`) para cima. */
function Moedas({ x, y, n }: { x: number; y: number; n: number }) {
  return (
    <g strokeWidth={1.5} style={traco("laranja")}>
      {Array.from({ length: n }, (_, i) => (
        <ellipse key={i} cx={x} cy={y - i * 7} rx={16} ry={5} style={tinta("amarelo")} />
      ))}
    </g>
  );
}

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
  // ─── O calendário de 07/12/2026 (MEL-1188) ───
  aniversario: (
    <g>
      <line x1={60} y1={108} x2={180} y2={108} stroke="currentColor" strokeOpacity={0.6} strokeWidth={2} strokeLinecap="round" />
      <rect x={78} y={74} width={84} height={33} rx={4} style={tinta("rosa")} />
      <rect x={90} y={54} width={60} height={21} rx={4} style={tinta("amarelo")} />
      <path d="M90 60 q7.5 8 15 0 t15 0 t15 0 t15 0" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
      <path d="M78 81 q10.5 9 21 0 t21 0 t21 0 t21 0" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
      {[104, 120, 136].map((x) => (
        <g key={x}>
          <rect x={x - 2} y={38} width={4} height={16} rx={1} style={tinta("gelo")} />
          <path d={`M${x} 22 C${x + 5} 28 ${x + 5} 35 ${x} 35 C${x - 5} 35 ${x - 5} 28 ${x} 22 Z`} style={tinta("laranja")} />
          <path d={`M${x} 28 C${x + 2.5} 31 ${x + 2.5} 34 ${x} 34 C${x - 2.5} 34 ${x - 2.5} 31 ${x} 28 Z`} style={tinta("amarelo")} />
        </g>
      ))}
      <Confete pontos={[[36, 30, "amarelo"], [58, 64, "verde"], [44, 96, "rosa"], [186, 26, "verde"], [204, 66, "amarelo"], [196, 100, "vermelho"], [70, 20, "vermelho"], [170, 46, "rosa"]]} />
    </g>
  ),
  "aniversario-de-casa": (
    <g>
      <line x1={20} y1={108} x2={220} y2={108} stroke="currentColor" strokeOpacity={0.5} strokeWidth={2} strokeLinecap="round" />
      <rect x={40} y={36} width={64} height={72} rx={3} fill="currentColor" fillOpacity={0.22} />
      {[48, 62, 76].flatMap((y) =>
        [48, 66, 84].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width={12} height={8} rx={1.5} fill="currentColor" fillOpacity={0.55} />),
      )}
      <rect x={64} y={92} width={16} height={16} rx={2} style={tinta("gelo")} />
      <path d="M144 14 L156 14 L170 50 L158 50 Z" style={tinta("vermelho")} />
      <path d="M184 14 L172 14 L158 50 L170 50 Z" style={tinta("verde")} />
      <circle cx={164} cy={70} r={24} style={tinta("amarelo")} />
      <circle cx={164} cy={70} r={17} fill="none" strokeWidth={2} style={traco("laranja")} />
      <path d={estrela(164, 70, 10)} style={tinta("laranja")} />
      <path d={estrela(214, 28, 6)} style={tinta("amarelo")} />
      <path d={estrela(120, 24, 5)} fill="currentColor" fillOpacity={0.8} />
    </g>
  ),
  pascoa: (
    <g>
      <path d="M10 108 L230 108" strokeWidth={2} strokeLinecap="round" style={traco("verde")} />
      <g strokeWidth={2} strokeLinecap="round" style={traco("verde")}>
        {[30, 44, 62, 178, 196, 214].map((x, i) => (
          <path key={x} d={`M${x} 108 L${x + (i % 2 ? 4 : -4)} 96`} />
        ))}
      </g>
      <Ovo x={82} y={84} s={1} cor="rosa" />
      <Ovo x={156} y={86} s={0.9} cor="verde" />
      <Ovo x={120} y={74} s={1.35} cor="amarelo" />
      <path d={estrela(46, 34, 6)} style={tinta("amarelo")} />
      <path d={estrela(196, 30, 7)} style={tinta("rosa")} />
      <path d={estrela(120, 16, 4)} fill="currentColor" fillOpacity={0.8} />
    </g>
  ),
  "black-friday": (
    <g>
      <line x1={40} y1={108} x2={200} y2={108} stroke="currentColor" strokeOpacity={0.5} strokeWidth={2} strokeLinecap="round" />
      <Sacola x={62} y={50} w={52} h={58} cor="vermelho" />
      <Sacola x={108} y={64} w={44} h={44} cor="amarelo" />
      <g transform="translate(160 34) rotate(24)">
        <path d="M0 0 L28 0 L40 15 L28 30 L0 30 Z" style={tinta("laranja")} />
        <circle cx={29} cy={15} r={3.5} fill="currentColor" />
      </g>
      <path d="M186 50 C196 66 186 80 198 94" fill="none" stroke="currentColor" strokeOpacity={0.6} strokeWidth={1.2} />
      <path d={estrela(40, 34, 7)} style={tinta("amarelo")} />
      <path d={estrela(214, 22, 5)} fill="currentColor" fillOpacity={0.8} />
      <path d={estrela(96, 22, 4)} style={tinta("rosa")} />
    </g>
  ),
  "dia-do-contador": (
    <g>
      <rect x={60} y={16} width={66} height={92} rx={8} fill="currentColor" fillOpacity={0.25} />
      <rect x={68} y={24} width={50} height={18} rx={3} style={tinta("gelo")} />
      {[58, 72, 86, 100].flatMap((cy, l) =>
        [74, 86, 98, 110].map((cx, c) =>
          c === 3 ? (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={4.5} style={tinta(l === 3 ? "verde" : "amarelo")} />
          ) : (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={4.5} fill="currentColor" fillOpacity={0.8} />
          ),
        ),
      )}
      <Moedas x={182} y={104} n={4} />
      <path d="M142 70 L162 52 L178 58 L208 24" fill="none" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" style={traco("verde")} />
      <path d="M196 22 L208 24 L206 36" fill="none" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" style={traco("verde")} />
      <path d={estrela(34, 40, 6)} style={tinta("amarelo")} />
    </g>
  ),
  "dia-da-mulher": (
    <g>
      <g strokeWidth={2.5} strokeLinecap="round" style={traco("verde")}>
        <path d="M96 40 C100 60 112 72 120 84" fill="none" />
        <path d="M120 30 L120 84" fill="none" />
        <path d="M144 40 C140 60 128 72 120 84" fill="none" />
        <path d="M84 60 C98 64 108 74 120 84" fill="none" />
        <path d="M156 60 C142 64 132 74 120 84" fill="none" />
      </g>
      <Tulipa x={96} y={36} cor="rosa" />
      <Tulipa x={120} y={26} cor="vermelho" />
      <Tulipa x={144} y={36} cor="laranja" />
      <Tulipa x={82} y={58} cor="amarelo" />
      <Tulipa x={158} y={58} cor="rosa" />
      <path d="M98 74 L142 74 L126 110 L114 110 Z" fill="currentColor" fillOpacity={0.3} />
      <ellipse cx={111} cy={80} rx={9} ry={5} transform="rotate(-20 111 80)" style={tinta("amarelo")} />
      <ellipse cx={129} cy={80} rx={9} ry={5} transform="rotate(20 129 80)" style={tinta("amarelo")} />
      <circle cx={120} cy={81} r={3.5} style={tinta("laranja")} />
      <path d={estrela(40, 40, 6)} style={tinta("amarelo")} />
      <path d={estrela(204, 34, 7)} style={tinta("rosa")} />
      <path d={estrela(196, 92, 4)} fill="currentColor" fillOpacity={0.8} />
      <path d={estrela(46, 90, 4)} fill="currentColor" fillOpacity={0.8} />
    </g>
  ),
  "dia-do-cliente": (
    <g>
      <rect x={36} y={20} width={88} height={48} rx={12} fill="currentColor" fillOpacity={0.25} />
      <path d="M54 66 L48 86 L72 66 Z" fill="currentColor" fillOpacity={0.25} />
      {[62, 80, 98].map((cx) => (
        <circle key={cx} cx={cx} cy={44} r={4.5} fill="currentColor" fillOpacity={0.85} />
      ))}
      <rect x={116} y={50} width={88} height={48} rx={12} style={tinta("amarelo")} />
      <path d="M186 96 L194 112 L168 96 Z" style={tinta("amarelo")} />
      <Coracao x={160} y={76} s={1.6} cor="vermelho" />
      <path d={estrela(214, 26, 7)} style={tinta("rosa")} />
      <path d={estrela(28, 96, 5)} style={tinta("amarelo")} />
      <path d={estrela(150, 22, 4)} fill="currentColor" fillOpacity={0.8} />
    </g>
  ),
  "dia-das-criancas": (
    <g>
      <path d="M86 14 L60 46 L86 46 Z" style={tinta("amarelo")} />
      <path d="M86 14 L112 46 L86 46 Z" style={tinta("vermelho")} />
      <path d="M60 46 L86 84 L86 46 Z" style={tinta("verde")} />
      <path d="M112 46 L86 84 L86 46 Z" style={tinta("rosa")} />
      <path d="M86 14 L86 84 M60 46 L112 46" stroke="currentColor" strokeOpacity={0.7} strokeWidth={1.2} />
      <path d="M86 84 C92 98 74 104 82 116" fill="none" stroke="currentColor" strokeOpacity={0.7} strokeWidth={1.2} />
      {[[88, 96, "amarelo"], [80, 108, "vermelho"]].map(([x, y, cor]) => (
        <path key={`${x}`} d={`M${x} ${y} l-6 -4 l0 8 Z M${x} ${y} l6 -4 l0 8 Z`} style={tinta(cor as Tinta)} />
      ))}
      <Balao x={160} y={36} cor="rosa" />
      <Balao x={188} y={48} cor="amarelo" />
      <Balao x={140} y={58} cor="verde" />
      <circle cx={30} cy={30} r={2.5} fill="currentColor" fillOpacity={0.8} />
      <circle cx={220} cy={96} r={2.5} fill="currentColor" fillOpacity={0.8} />
    </g>
  ),
  "meio-ambiente": (
    <g>
      <circle cx={120} cy={64} r={36} style={tinta("gelo")} />
      <path d="M96 44 C106 36 118 40 116 50 C114 58 104 56 102 64 C100 72 90 68 90 58 C90 52 92 48 96 44 Z" style={tinta("verde")} />
      <path d="M128 66 C138 58 152 62 150 74 C148 86 134 92 128 82 C125 76 123 70 128 66 Z" style={tinta("verde")} />
      <path d="M124 36 C130 34 138 38 134 44 C130 48 122 44 124 36 Z" style={tinta("verde")} />
      <path d="M120 28 L120 14" strokeWidth={2.5} strokeLinecap="round" style={traco("verde")} />
      <path d="M120 18 C110 18 104 10 104 4 C112 4 120 10 120 18 Z" style={tinta("verde")} />
      <path d="M120 16 C130 16 136 8 136 2 C128 2 120 8 120 16 Z" style={tinta("verde")} />
      <circle cx={204} cy={30} r={11} style={tinta("amarelo")} />
      <Folha x={40} y={82} giro={-40} cor="verde" />
      <Folha x={196} y={88} giro={30} cor="amarelo" />
      {[[44, 30], [64, 52], [176, 60]].map(([x, y]) => (
        <path key={`${x}-${y}`} d={`M${x} ${y - 6} C${x + 4} ${y} ${x + 4} ${y + 4} ${x} ${y + 4} C${x - 4} ${y + 4} ${x - 4} ${y} ${x} ${y - 6} Z`} style={tinta("gelo")} />
      ))}
    </g>
  ),
  "dia-da-arvore": (
    <g>
      <line x1={30} y1={108} x2={210} y2={108} strokeWidth={2} strokeLinecap="round" style={traco("verde")} />
      <path d="M114 108 L116 66 L124 66 L126 108 Z" fill="currentColor" fillOpacity={0.6} />
      <path d="M120 80 L104 66 M120 74 L136 62" stroke="currentColor" strokeOpacity={0.6} strokeWidth={3} strokeLinecap="round" />
      <circle cx={96} cy={56} r={20} style={tinta("verde")} />
      <circle cx={144} cy={56} r={20} style={tinta("verde")} />
      <circle cx={108} cy={34} r={18} style={tinta("verde")} />
      <circle cx={134} cy={34} r={18} style={tinta("verde")} />
      <circle cx={120} cy={50} r={22} style={tinta("verde")} />
      {[[100, 44, "rosa"], [128, 26, "rosa"], [146, 52, "amarelo"], [114, 62, "rosa"], [90, 62, "amarelo"], [138, 66, "rosa"], [118, 36, "amarelo"]].map(([x, y, cor]) => (
        <circle key={`${x}-${y}`} cx={Number(x)} cy={Number(y)} r={3.5} style={tinta(cor as Tinta)} />
      ))}
      <path d="M40 108 L44 98 M50 108 L48 100 M190 108 L194 98 M200 108 L198 100" strokeWidth={2} strokeLinecap="round" style={traco("verde")} />
      <circle cx={204} cy={30} r={10} style={tinta("amarelo")} />
    </g>
  ),
  folclore: (
    <g>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const y = 50 + i * 11;
        const w = 44 - i * 6.5;
        const cx = 120 + (i % 2 ? 4 : -2) + i;
        return <path key={i} d={`M${cx - w} ${y} Q${cx} ${y + 8} ${cx + w} ${y}`} fill="none" stroke="currentColor" strokeOpacity={0.65} strokeWidth={2.5} strokeLinecap="round" />;
      })}
      {/* A carapuça vermelha do Saci, caída para o lado, sobre o redemoinho. */}
      <path d="M100 42 C96 22 114 6 138 6 C154 6 164 16 160 28 C152 20 140 20 136 30 L138 42 Z" style={tinta("vermelho")} />
      <path d="M100 42 L138 42" stroke="currentColor" strokeOpacity={0.35} strokeWidth={2} strokeLinecap="round" />
      <Folha x={46} y={44} giro={-50} cor="laranja" />
      <Folha x={196} y={70} giro={60} cor="verde" />
      <Folha x={62} y={92} giro={20} cor="amarelo" />
      <Folha x={184} y={28} giro={-20} cor="laranja" />
    </g>
  ),
  "dia-do-amigo": (
    <g>
      <circle cx={92} cy={48} r={14} fill="currentColor" fillOpacity={0.9} />
      <path d="M66 108 C66 82 76 68 92 68 C108 68 118 82 118 108 Z" style={tinta("amarelo")} />
      <circle cx={148} cy={48} r={14} fill="currentColor" fillOpacity={0.9} />
      <path d="M122 108 C122 82 132 68 148 68 C164 68 174 82 174 108 Z" style={tinta("verde")} />
      <Coracao x={120} y={22} s={1.3} cor="rosa" />
      <Confete pontos={[[40, 34, "amarelo"], [52, 80, "rosa"], [196, 30, "verde"], [206, 82, "amarelo"], [30, 104, "vermelho"], [216, 108, "rosa"]]} />
    </g>
  ),
  "dia-do-cafe": (
    <g>
      <ellipse cx={120} cy={106} rx={54} ry={8} fill="currentColor" fillOpacity={0.45} />
      <path d="M154 66 C174 64 174 92 150 90" fill="none" stroke="currentColor" strokeOpacity={0.9} strokeWidth={6} />
      <path d="M84 58 L156 58 L150 96 C148 102 142 104 136 104 L104 104 C98 104 92 102 90 96 Z" fill="currentColor" fillOpacity={0.9} />
      <ellipse cx={120} cy={58} rx={36} ry={6} style={tinta("laranja")} />
      <g fill="none" stroke="currentColor" strokeOpacity={0.6} strokeWidth={2.5} strokeLinecap="round">
        {[104, 120, 136].map((x) => (
          <path key={x} d={`M${x} 46 C${x - 6} 38 ${x + 6} 30 ${x} 20`} />
        ))}
      </g>
      <Grao x={40} y={82} giro={-30} />
      <Grao x={60} y={102} giro={20} />
      <Grao x={196} y={84} giro={40} />
      <Grao x={210} y={40} giro={-10} />
      <Grao x={34} y={40} giro={60} />
    </g>
  ),
  "imposto-de-renda": (
    <g>
      <path d="M64 12 L128 12 L146 30 L146 110 L64 110 Z" style={tinta("gelo")} />
      <path d="M128 12 L128 30 L146 30 Z" fill="currentColor" fillOpacity={0.55} />
      <g strokeWidth={3} strokeLinecap="round" style={traco("laranja")}>
        {[42, 54, 66, 78].map((y, i) => (
          <line key={y} x1={76} y1={y} x2={i % 2 ? 118 : 134} y2={y} />
        ))}
      </g>
      <path d="M78 94 L86 101 L100 86" fill="none" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" style={traco("verde")} />
      <circle cx={182} cy={66} r={26} style={tinta("amarelo")} />
      <g strokeLinecap="round" style={traco("vermelho")}>
        <line x1={182} y1={66} x2={182} y2={50} strokeWidth={3} />
        <line x1={182} y1={66} x2={194} y2={72} strokeWidth={3} />
      </g>
      {[0, 90, 180, 270].map((g) => (
        <line key={g} x1={182} y1={44} x2={182} y2={48} strokeWidth={2} transform={`rotate(${g} 182 66)`} style={traco("laranja")} />
      ))}
      <path d={estrela(36, 36, 6)} fill="currentColor" fillOpacity={0.8} />
    </g>
  ),
  "decimo-terceiro": (
    <g>
      <Nota x={82} y={50} giro={-12} />
      <Nota x={96} y={72} giro={6} />
      <Moedas x={170} y={104} n={5} />
      <Moedas x={204} y={104} n={3} />
      <path d={estrela(150, 30, 7)} style={tinta("amarelo")} />
      <path d={estrela(204, 52, 5)} fill="currentColor" fillOpacity={0.8} />
      <path d={estrela(36, 96, 5)} style={tinta("amarelo")} />
    </g>
  ),
  "dia-das-maes": (
    <g>
      <rect x={70} y={60} width={100} height={50} rx={4} fill="currentColor" fillOpacity={0.25} />
      <path d="M70 60 L120 92 L170 60" fill="none" stroke="currentColor" strokeOpacity={0.7} strokeWidth={2} strokeLinejoin="round" />
      <Coracao x={120} y={46} s={2.6} cor="rosa" />
      <Coracao x={56} y={36} s={1} cor="vermelho" />
      <Coracao x={190} y={30} s={1.2} cor="vermelho" />
      <Coracao x={200} y={84} s={0.8} cor="rosa" />
      <Coracao x={40} y={88} s={0.8} cor="rosa" />
      <circle cx={30} cy={50} r={2.5} fill="currentColor" fillOpacity={0.8} />
      <circle cx={214} cy={56} r={2.5} fill="currentColor" fillOpacity={0.8} />
    </g>
  ),
  "dia-dos-pais": (
    <g>
      <path d="M60 120 L60 40 L100 22 L140 22 L180 40 L180 120 Z" fill="currentColor" fillOpacity={0.22} />
      <path d="M100 22 L120 46 L106 56 L92 30 Z" fill="currentColor" fillOpacity={0.85} />
      <path d="M140 22 L120 46 L134 56 L148 30 Z" fill="currentColor" fillOpacity={0.85} />
      <path d="M112 44 L128 44 L124 56 L116 56 Z" style={tinta("vermelho")} />
      <path d="M116 56 L124 56 L134 102 L120 116 L106 102 Z" style={tinta("vermelho")} />
      {[[120, 68], [115, 82], [125, 82], [120, 96]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={2.5} style={tinta("amarelo")} />
      ))}
      <Coracao x={36} y={40} s={1.1} cor="rosa" />
      <path d={estrela(206, 34, 7)} style={tinta("amarelo")} />
      <path d={estrela(212, 90, 4)} fill="currentColor" fillOpacity={0.8} />
      <circle cx={28} cy={92} r={2.5} fill="currentColor" fillOpacity={0.8} />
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
