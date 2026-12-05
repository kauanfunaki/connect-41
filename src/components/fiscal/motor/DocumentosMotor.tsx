import { Button } from "@/components/ui/Button";
import { BotaoDaDica } from "@/components/dre/BotaoDaDica";
import { Selo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import type { TelaDoMotor } from "@/lib/fiscal/motor/tela";
import { hrefComParams } from "@/lib/fiscal/motor/url";
import { data } from "@/lib/fiscal/motor/formato";
import { formatarReais } from "@/lib/format";
import { carregarAcervo } from "@/lib/fiscal/motor/telas/documentos";
import type { Params } from "@/lib/fiscal/motor/telas/comum";
import { ErroDaLeitura, EscolhaUmEstabelecimento } from "./LeituraDoMotor";

const CAMINHO = "/sped-fiscal/motor/documentos";

const FILTROS_DO_ACERVO: CampoDeFiltro[] = [
  { chave: "tipo", rotulo: "Tipo", opcoes: [{ value: "NFE", label: "NF-e" }, { value: "NFCE", label: "NFC-e" }, { value: "NFSE", label: "NFS-e" }, { value: "CTE", label: "CT-e" }] },
  { chave: "sentido", rotulo: "Sentido", opcoes: [{ value: "entrada", label: "Entrada" }, { value: "saida", label: "Saída" }] },
];

/**
 * Aba Acervo no modo motor (§11.1): a projeção `FiscalDocument` que a
 * sincronização com o índice do SPED já mantém — a mesma fonte de
 * /documentos-fiscais, nunca uma segunda listagem. O detalhe e o PDF abrem lá.
 * `cfop`, `ncm`, `cst`, destino, crédito e situação de classificação não têm
 * fonte por documento: as colunas não existem aqui.
 */
export async function AcervoMotor({ tela, params }: { tela: TelaDoMotor; params: Params }) {
  const { contexto, estabelecimento } = tela;
  if (!contexto) return null;
  if (!estabelecimento) return <EscolhaUmEstabelecimento porQue="O acervo mostra os documentos de um estabelecimento por vez, na competência escolhida." />;
  const acervo = await carregarAcervo(tela, params);
  const abreNoAcervo = tela.modulos.includes("fiscal_documentos");
  const hrefAcervo = `/documentos-fiscais?empresa=${encodeURIComponent(estabelecimento.companyId)}&competencia=${contexto.competencia}`;
  if (acervo.erro !== null) return <ErroDaLeitura falha={acervo} hrefDeNovo={hrefComParams(CAMINHO, params)} />;
  const a = acervo.dados;
  return <div className="space-y-4">
    {/* Menos texto (MEL-979): o que entra no acervo foi para o "?" da barra. */}
    <CascoDaTabela contagem={contarItens(a.total, "documento", "documentos", a.totalLimitado)} fora={<BotaoDaDica rotulo="o acervo" dica="Os documentos que a sincronização com o SPED já trouxe para o Connect. Os recusados na importação ficam em Enviar documentos, na aba Recusados. CT-e continua na consulta ao vivo." />} filtros={<FiltrosDaTela naBarra campos={FILTROS_DO_ACERVO} />} acoes={abreNoAcervo && <Button variant="secondary" href={hrefAcervo}>Abrir no acervo</Button>}>
      <TabelaFiscal vazio="Nenhum documento neste filtro." descricaoVazio={`Competência ${contexto.competencia} · ${estabelecimento.companyNome}.`} colunas={["Número", "Tipo", "Sentido", "Participante", "Emissão", "Valor", "XML", ...(abreNoAcervo ? ["Ações"] : [])]} linhas={a.linhas.map((d) => ({ id: d.id, celulas: [
        d.numero,
        d.tipo,
        d.sentido ?? <Selo key="s" tom="neutro">Sentido indefinido</Selo>,
        <span key="p" className="block max-w-64 break-words">{d.participante}</span>,
        data(d.emitidoEm.toISOString()),
        <span key="v" className="tabular-nums">{d.valor === null ? "—" : formatarReais(d.valor)}</span>,
        d.xml ? "Sim" : "Não",
        ...(abreNoAcervo ? [<Button key="a" size="xs" variant="secondary" href={`/documentos-fiscais/${d.id}`}>Abrir</Button>] : []),
      ] }))} />
    </CascoDaTabela>
    {(a.pagina > 1 || a.temProxima) && <div className="flex flex-wrap gap-3">
      {a.pagina > 1 && <Button size="sm" variant="secondary" href={hrefComParams(CAMINHO, params, { pagina: a.pagina - 1 === 1 ? null : a.pagina - 1 })} scroll={false}>Página anterior</Button>}
      {a.temProxima && <Button size="sm" variant="secondary" href={hrefComParams(CAMINHO, params, { pagina: a.pagina + 1 })} scroll={false}>Próxima página</Button>}
    </div>}
  </div>;
}
