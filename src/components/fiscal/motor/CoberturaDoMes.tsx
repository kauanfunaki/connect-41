import { FileText, Truck } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Selo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { Colunas } from "@/components/shared/Graficos";
import { BlocoFiscal, TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import type { Leitura } from "@/lib/fiscal/motor/leitura";
import type { MotorDoEscritorio } from "@/lib/fiscal/motor/servidor";
import type { RespostaDaCobertura } from "@/lib/sped/telasDoMotor";
import { doMotor } from "@/lib/fiscal/motor/leitura";
import { contagemDoMotor, data, dataHora } from "@/lib/fiscal/motor/formato";
import { mesPorExtenso } from "@/lib/fiscal/sped/formato";
import { diasDoGrafico, mesesDoAno, seriesComparadas, tiposDaCobertura, variacaoEmTexto, vereditoDaCobertura } from "@/lib/fiscal/motor/cobertura";
import { ErroDaLeitura } from "./LeituraDoMotor";

const COR_DO_MOTIVO: Record<string, "perigo" | "atencao" | "neutro"> = { vermelho: "perigo", amarelo: "atencao", cinza: "neutro" };
/** O que a cor do motivo quer dizer (auditoria de UX, 30/10/2026): nunca o nome da cor. */
const ROTULO_DO_MOTIVO: Record<string, string> = { vermelho: "Grave", amarelo: "Conferir", cinza: "Informativo" };
const ESTADO: Record<string, { tom: "marca" | "perigo" | "neutro"; texto: string }> = { apurando: { tom: "marca", texto: "Apurando" }, ok: { tom: "neutro", texto: "Apurada" }, erro: { tom: "perigo", texto: "Erro na apuração" } };
const ICONE = { cte: <Truck />, nfe: <FileText /> };

/**
 * O alto do Progresso (06/12/2026, MEL-1132, seção 5 A; era a tela Cobertura):
 * o que chegou de cada tipo de documento no mês contra o mês anterior, com o
 * veredito e os motivos do motor. Sem a cobertura (ou sem um tipo), o tipo diz
 * "Nada ainda" e leva a Enviar documentos, em vez de cinco cartões iguais em
 * "Esperando". O CT-e por dia e por série, que a tela Cobertura mostrava
 * aberto, fica num bloco recolhido. O "Apurar cobertura" está no alto da tela.
 */
export function CoberturaDoMesDaEmpresa({ competencia, leitura, motivo, hrefEnviar, hrefDeNovo, comApurar }: {
  competencia: string;
  /** A leitura do motor; nula quando não há motor ou estabelecimento (`motivo` diz por quê). */
  leitura: Leitura<RespostaDaCobertura> | null;
  motivo: string | null;
  /** Enviar documentos com o recorte; nulo para quem não abre a tela. */
  hrefEnviar: string | null;
  hrefDeNovo: string;
  /** A pessoa vê o "Apurar cobertura" no alto. */
  comApurar: boolean;
}) {
  const titulo = `Documentos de ${mesPorExtenso(competencia)}`;
  if (!leitura) return <BlocoFiscal titulo={titulo}><Aviso tom="neutro">{motivo ?? "A cobertura do mês vem do motor SPED."} A cobertura e as extrações vêm do motor.</Aviso></BlocoFiscal>;
  if (leitura.erro !== null) return <ErroDaLeitura falha={leitura} hrefDeNovo={hrefDeNovo} />;

  const { registro: r, anterior, avaliacao } = leitura.dados;
  const tipos = tiposDaCobertura(r, anterior, avaliacao?.variacao_cte);
  const apurando = r?.estado === "apurando" && !r.abandonada;
  const veredito = vereditoDaCobertura(avaliacao?.semaforo);
  const situacao = !r ? { tom: "neutro" as const, texto: "Não apurada" }
    : r.abandonada ? { tom: "atencao" as const, texto: "Apuração abandonada" }
      : r.estado === "ok" ? { tom: veredito.tom, texto: veredito.rotulo }
        : ESTADO[r.estado] ?? { tom: "neutro" as const, texto: r.estado };
  const descricao = !r ? "Cobertura ainda não apurada" : apurando ? "Apurando agora" : r.apurado_em ? `Cobertura apurada em ${dataHora(r.apurado_em)}` : undefined;
  const faltaAlgum = tipos.some((t) => t.quantidade === null);
  const motivos = avaliacao?.motivos ?? [];

  return <BlocoFiscal titulo={titulo} descricao={descricao} acao={<Selo tom={situacao.tom}>{situacao.texto}</Selo>}>
    <div className="space-y-4">
      {r?.abandonada && <Aviso tom="atencao">A apuração ficou “apurando” por mais de 15 minutos e foi dada como abandonada. Apure de novo.</Aviso>}
      {r?.mensagem && <Aviso tom={r.estado === "erro" ? "perigo" : "neutro"}>{r.mensagem}</Aviso>}
      <FaixaDeTotais className="" destaque={false} itens={tipos.map((t) => ({
        rotulo: t.rotulo,
        valor: t.quantidade === null ? "Nada ainda" : contagemDoMotor(t.quantidade),
        icone: ICONE[t.chave],
        detalhe: t.detalhe,
        ...(t.quantidade === null ? { tom: "text-fg-muted", ...(hrefEnviar ? { href: hrefEnviar } : {}) } : {}),
      }))} />
      {(faltaAlgum || !r) && <div className="flex flex-wrap items-center gap-3">
        {faltaAlgum && hrefEnviar && <Button variant="secondary" size="sm" href={hrefEnviar}>Enviar documentos</Button>}
        {!r && <p className="text-helper text-fg-muted">{comApurar ? "Com os documentos no motor, use “Apurar cobertura” no alto: a apuração vai para a fila e leva alguns minutos." : "A apuração é feita por quem age no acervo do SPED."}</p>}
      </div>}
      {motivos.length > 0 && <ul className="space-y-2" aria-label="Motivos do veredito">
        {motivos.map((m, i) => <li key={i} className="flex items-start gap-2 text-ui text-fg"><Selo tom={COR_DO_MOTIVO[m.cor] ?? "neutro"}>{ROTULO_DO_MOTIVO[m.cor] ?? m.cor}</Selo><span>{m.texto}</span></li>)}
      </ul>}
      {r && <PorDiaEPorSerie competencia={competencia} registro={r} anterior={anterior} />}
    </div>
  </BlocoFiscal>;
}

function PorDiaEPorSerie({ competencia, registro: r, anterior }: { competencia: string; registro: NonNullable<RespostaDaCobertura["registro"]>; anterior: RespostaDaCobertura["anterior"] }) {
  const dias = diasDoGrafico(competencia, r);
  const series = seriesComparadas(r.cte_por_serie, anterior?.cte_por_serie ?? null);
  const semNada = r.dias_sem_nada.length;
  const resumo = [contarItens(series.length, "série", "séries"), semNada ? `${semNada} ${semNada === 1 ? "dia" : "dias"} sem documento` : null].filter(Boolean).join(" · ");
  return <BlocoRecolhivel titulo="CT-e por dia e por série" resumo={resumo} className="bg-surface-2" classeDoConteudo="space-y-4 px-4 pb-4">
    <section aria-label="CT-e por dia" className="space-y-2">
      <Colunas titulo="CT-e por dia" vazio="Nenhum CT-e por dia nesta apuração." colunas={dias.map((x) => ({ chave: x.data, rotulo: x.dia, valor: x.cte, dica: x.semNada ? "Sem nenhum documento" : undefined }))} />
      {semNada > 0 && <p className="text-helper text-fg-muted">Sem nenhum documento: {r.dias_sem_nada.map((x) => data(x)).join(", ")}.</p>}
    </section>
    <CascoDaTabela contagem={contarItens(series.length, "série", "séries")}>
      <TabelaFiscal vazio="Sem CT-e por série." descricaoVazio="" colunas={["Série", "Nesta competência", "Anterior", "Variação"]} linhas={series.map((s) => ({ id: s.serie, celulas: [
        s.serie, contagemDoMotor(s.atual), contagemDoMotor(s.anterior), variacaoEmTexto(s.variacao),
      ] }))} />
    </CascoDaTabela>
  </BlocoRecolhivel>;
}

/**
 * Embaixo, os 12 meses do ano da competência (06/12/2026, MEL-1132, seção 5 A;
 * eram as "Competências já apuradas" da tela Cobertura): a situação da
 * cobertura de cada mês do estabelecimento, cada mês abrindo o Progresso dele.
 * Lê a lista de coberturas do motor, por isso carrega depois do alto.
 */
export async function CoberturaNoAno({ motor, raiz, estabelecimentoId, competencia, hrefDoMes, hrefDeNovo }: {
  motor: MotorDoEscritorio;
  raiz: string;
  estabelecimentoId: number;
  competencia: string;
  hrefDoMes: (competencia: string) => string;
  hrefDeNovo: string;
}) {
  const lista = await doMotor(() => motor.cliente.listarCoberturas(raiz, { empresa_id: estabelecimentoId, limite: 60 }));
  const ano = competencia.slice(0, 4);
  if (lista.erro !== null) return <BlocoFiscal titulo={`Cobertura em ${ano}`}><ErroDaLeitura falha={lista} hrefDeNovo={hrefDeNovo} /></BlocoFiscal>;
  const meses = mesesDoAno(competencia, lista.dados.filter((c) => c.empresa_id === estabelecimentoId));
  const apuradas = meses.filter((m) => m.apurada).length;
  return <BlocoFiscal titulo={`Cobertura em ${ano}`} descricao={`${apuradas} de 12 meses apurados. Clique num mês para abrir.`}>
    <ol className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6" aria-label={`Cobertura dos meses de ${ano}`}>
      {meses.map((m) => {
        const atual = m.competencia === competencia;
        return <li key={m.competencia}>
          <Card href={hrefDoMes(m.competencia)} aria-current={atual ? "date" : undefined}
            className={`flex h-full flex-col items-center gap-1.5 px-2 py-2.5 ${atual ? "border-brand bg-brand-subtle" : ""}`.trim()}>
            <span className={`text-ui font-semibold ${atual ? "text-fg" : "text-fg-secondary"}`}>{m.rotulo}<span className="sr-only">/{ano}</span></span>
            <Selo tom={m.situacao.tom}>{m.situacao.texto}</Selo>
          </Card>
        </li>;
      })}
    </ol>
  </BlocoFiscal>;
}
