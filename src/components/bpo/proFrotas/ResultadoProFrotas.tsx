"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, Ban, CircleCheck, CircleHelp, Clock3, Download, FileArchive, Group, Hourglass, Layers, Receipt, Save, Scale, TriangleAlert } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Button } from "@/components/ui/Button";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Selo } from "@/components/ui/Selo";
import { Tabs } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { formatDateBR, formatMoney } from "@/lib/contabil-core/extratoSispag/money";
import { formatarNumero } from "@/lib/format";
import { formatCnpj } from "@/lib/bpo/proFrotas/cnpj";
import type { ResultadoNoConnect } from "@/lib/bpo/proFrotas/conectado";
import { chavesDoZip, notaCasaComABusca, ORDEM_NA_TELA, ROTULO_NO_SELO, separarPendentes, somar, TOM_DA_SITUACAO, type QualZip } from "@/lib/bpo/proFrotas/tela";
import { CATEGORY_LABEL, type Category, type ResultNote, type XmlNote } from "@/lib/bpo/proFrotas/tipos";
import { NotaDaCobranca } from "./NotaDaCobranca";

type Aba = Category | "todas" | "pendentes";

const POR_VEZ = 200;
const n0 = (n: number) => formatarNumero(n, 0);
const dia = (iso: string | null) => (iso ? formatDateBR(iso) : "—");

const ICONE: Record<Category, React.ReactNode> = {
  divergentGroup: <Group size={16} />,
  divergent: <Scale size={16} />,
  cancelled: <Ban size={16} />,
  notFound: <CircleHelp size={16} />,
  disregarded: <Hourglass size={16} />,
  identical: <CircleCheck size={16} />,
};

const ZIPS: { qual: QualZip; rotulo: string }[] = [
  { qual: "conciliadas", rotulo: "XMLs das notas cobradas" },
  { qual: "conferencia", rotulo: "XMLs para conferir" },
  { qual: "pendentes", rotulo: "XMLs ainda não cobrados" },
];

/** Baixa o arquivo que um POST devolve. */
async function baixarPorPost(url: string, corpo: unknown, padrao: string): Promise<{ erro: string } | { fora: number }> {
  const resp = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => null);
  if (!resp?.ok) {
    const lido = (await resp?.json().catch(() => null)) as { error?: string } | null;
    return { erro: lido?.error ?? "Não deu para gerar o arquivo. Tente de novo." };
  }
  const cabecalho = resp.headers.get("Content-Disposition") ?? "";
  const nome = decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(cabecalho)?.[1] ?? /filename="([^"]+)"/.exec(cabecalho)?.[1] ?? padrao);
  const endereco = URL.createObjectURL(await resp.blob());
  const a = document.createElement("a");
  a.href = endereco;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(endereco);
  return { fora: Number(resp.headers.get("X-Fora-Do-Zip") ?? 0) };
}

/** O resultado do confronto: os valores, as notas por situação e o que ainda não foi cobrado. */
export function ResultadoProFrotas({
  resultado: r,
  empresaId,
  poderes,
  planilhas,
  jaSalva = false,
  aoVoltar,
  aoSalvar,
}: {
  resultado: ResultadoNoConnect;
  empresaId: string;
  poderes: { salvar: boolean; baixarXml: boolean };
  /** Os nomes das planilhas; sem eles é uma validação salva, aberta para consulta. */
  planilhas?: string[];
  jaSalva?: boolean;
  aoVoltar?: () => void;
  aoSalvar?: () => void;
}) {
  const toast = useToast();
  const porSituacao = useMemo(() => new Map(ORDEM_NA_TELA.map((c) => [c, r.notes.filter((n) => n.category === c)])), [r]);
  const { dosPostos, deOutros } = useMemo(() => separarPendentes(r.pending, r.notes), [r]);
  const [aba, setAba] = useState<Aba>(() => ORDEM_NA_TELA.find((c) => c !== "identical" && porSituacao.get(c)!.length > 0) ?? "todas");
  const [busca, setBusca] = useState("");
  const [mostrar, setMostrar] = useState(POR_VEZ);
  const [comOutros, setComOutros] = useState(false);
  const [aberta, setAberta] = useState<ResultNote | null>(null);
  const [ocupado, setOcupado] = useState<"salvar" | "excel" | QualZip | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [salva, setSalva] = useState(false);

  const de = (...cs: Category[]) => cs.flatMap((c) => porSituacao.get(c)!);
  const valor = (notas: ResultNote[]) => somar(notas.map((n) => n.sheetAmount));
  const conferir = de("divergentGroup", "divergent", "cancelled", "disregarded");
  const semNota = de("notFound");
  const notas =
    aba === "pendentes"
      ? []
      : (aba === "todas" ? de(...ORDEM_NA_TELA) : de(aba)).filter((n) => notaCasaComABusca({ numero: n.sheet.number, cnpj: n.sheet.stationCnpj, nomes: [n.xml?.issuerName ?? "", n.sheet.stationName] }, busca));
  const pendentes =
    aba === "pendentes" ? (comOutros ? [...dosPostos, ...deOutros] : dosPostos).filter((x) => notaCasaComABusca({ numero: x.number, cnpj: x.issuerCnpj, nomes: [x.issuerName] }, busca)) : [];
  const total = aba === "pendentes" ? pendentes.length : notas.length;
  const { settings, stats } = r;

  async function salvar() {
    setConfirmar(false);
    setOcupado("salvar");
    const resp = await fetch("/api/pro-frotas/validacoes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ empresa: empresaId, planilhas, resultado: r }),
    }).catch(() => null);
    const corpo = (await resp?.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    setOcupado(null);
    if (!corpo?.ok) {
      toast.error(corpo?.error ?? "Não deu para salvar. Tente de novo.");
      return;
    }
    setSalva(true);
    toast.success("Validação salva. As notas cobradas aqui não voltam como pendentes.");
    aoSalvar?.();
  }

  async function baixar(qual: "excel" | QualZip) {
    setOcupado(qual);
    const saida =
      qual === "excel"
        ? await baixarPorPost("/api/pro-frotas/relatorio", r, "Validação Pro Frotas.xlsx")
        : await baixarPorPost("/api/documentos-fiscais/xml", { empresa: empresaId, chaves: chavesDoZip(qual, r.notes, dosPostos) }, "xmls.zip");
    setOcupado(null);
    if ("erro" in saida) toast.error(saida.erro);
    else if (saida.fora > 0) toast.success(`ZIP baixado. ${n0(saida.fora)} XML não estão guardados no Connect e ficaram fora dele.`);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {aoVoltar && (
          <Button type="button" variant="secondary" size="sm" onClick={aoVoltar}>
            <ArrowLeft size={14} aria-hidden /> Voltar aos arquivos
          </Button>
        )}
        <span className="text-ui text-fg-secondary">
          Até <strong className="font-semibold text-fg">{formatDateBR(settings.periodEnd)}</strong> · prazo de {settings.maxDays} dias · tolerância de {formatMoney(settings.tolerance)}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => baixar("excel")} loading={ocupado === "excel"} loadingLabel="Gerando…" disabled={ocupado !== null}>
            <Download size={14} aria-hidden /> Baixar Excel
          </Button>
          {planilhas && poderes.salvar && (
            <Button type="button" size="sm" onClick={() => (jaSalva ? setConfirmar(true) : salvar())} loading={ocupado === "salvar"} loadingLabel="Salvando…" disabled={ocupado !== null || salva}>
              <Save size={14} aria-hidden /> {salva ? "Salva" : "Salvar validação"}
            </Button>
          )}
          {poderes.baixarXml && (
            <MenuDeMaisAcoes size="md" width={240} sempreMenu fechaAoEscolher rotulo="Baixar XMLs">
              {ZIPS.map((z) => {
                const n = chavesDoZip(z.qual, r.notes, dosPostos).length;
                return (
                  <ItemDoMenu key={z.qual} icone={<FileArchive size={14} />} disabled={n === 0 || ocupado !== null} onClick={() => baixar(z.qual)}>
                    {z.rotulo} ({n0(n)})
                  </ItemDoMenu>
                );
              })}
            </MenuDeMaisAcoes>
          )}
        </div>
      </div>

      {settings.cnpjConversions && settings.cnpjConversions.length > 0 && (
        <Aviso tom="info">
          Na planilha, o CNPJ da empresa veio como {settings.cnpjConversions.map((c) => formatCnpj(c.from)).join(", ")}. As notas comparadas são as de {formatCnpj(settings.companyCnpj)}.
        </Aviso>
      )}
      {r.cobradasDeNovo > 0 && (
        <Aviso tom="perigo" icone={<TriangleAlert size={14} aria-hidden />}>
          {r.cobradasDeNovo === 1 ? "1 nota já tinha sido cobrada" : `${n0(r.cobradasDeNovo)} notas já tinham sido cobradas`} em outra validação salva. A observação de cada uma diz qual.
        </Aviso>
      )}

      <FaixaDeTotais
        className=""
        itens={[
          { rotulo: "Cobrado na planilha", valor: formatMoney(valor(r.notes)), icone: <Receipt />, detalhe: `${n0(r.notes.length)} ${r.notes.length === 1 ? "nota" : "notas"}` },
          { rotulo: "Bate com a nota", valor: formatMoney(valor(de("identical"))), icone: <CircleCheck />, tom: "text-success-fg" },
          { rotulo: "Para conferir", valor: formatMoney(valor(conferir)), icone: <TriangleAlert />, tom: conferir.length > 0 ? "text-warning-fg" : undefined, detalhe: "divergentes, canceladas e fora do prazo" },
          { rotulo: "Sem nota", valor: formatMoney(valor(semNota)), icone: <CircleHelp />, tom: semNota.length > 0 ? "text-danger-fg" : undefined },
        ]}
      />

      <div>
        <Tabs
          aria-label="Situação das notas"
          active={aba}
          onChange={(nova) => {
            setAba(nova as Aba);
            setMostrar(POR_VEZ);
          }}
          className="mb-4"
          tabs={[
            { key: "todas", label: "Todas", icon: <Layers size={16} />, count: r.notes.length },
            ...ORDEM_NA_TELA.filter((c) => porSituacao.get(c)!.length > 0).map((c) => ({ key: c as string, label: CATEGORY_LABEL[c], icon: ICONE[c], count: porSituacao.get(c)!.length })),
            { key: "pendentes", label: "Ainda não cobradas", icon: <Clock3 size={16} />, count: dosPostos.length },
          ]}
        />
        {aba === "pendentes" && (
          <p className="mb-3 text-ui text-fg-secondary">
            NF-e dos postos desta planilha que não entraram na cobrança. {planilhas ? "Com a validação salva, o" : "O"} Connect as procura de novo no próximo período, sem precisar guardar ZIP.
            {r.depoisDoPeriodo > 0 && ` As emitidas depois de ${formatDateBR(settings.periodEnd)} (${n0(r.depoisDoPeriodo)}) ficam para a próxima.`}
          </p>
        )}
        <CascoDaTabela
          busca={
            <CampoDeBusca
              aria-label="Buscar nota"
              placeholder="Nota, posto ou CNPJ"
              className="w-64 max-w-full"
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value);
                setMostrar(POR_VEZ);
              }}
            />
          }
          acoes={
            aba === "pendentes" && deOutros.length > 0 ? (
              <Button type="button" variant="secondary" size="sm" aria-pressed={comOutros} onClick={() => setComOutros((v) => !v)}>
                {comOutros ? "Só dos postos da planilha" : `Incluir outros fornecedores (${n0(deOutros.length)})`}
              </Button>
            ) : undefined
          }
          contagem={contarItens(total, "nota", "notas")}
          total={formatMoney(aba === "pendentes" ? somar(pendentes.map((x) => x.amount)) : valor(notas))}
        >
          {total === 0 ? (
            <EmptyState icon={<Receipt />} title="Nenhuma nota aqui" description={busca ? "Tente outra busca." : aba === "pendentes" ? "Todas as notas destes postos entraram na cobrança." : undefined} />
          ) : aba === "pendentes" ? (
            <TabelaDePendentes notas={pendentes.slice(0, mostrar)} />
          ) : (
            <TabelaDeNotas notas={notas.slice(0, mostrar)} aoAbrir={setAberta} />
          )}
        </CascoDaTabela>
        {total > mostrar && (
          <div className="mt-3 flex items-center gap-3 text-ui text-fg-muted">
            Mostrando {n0(mostrar)} de {n0(total)}
            <Button type="button" variant="secondary" size="sm" onClick={() => setMostrar((m) => m + POR_VEZ)}>
              Mostrar mais {n0(Math.min(POR_VEZ, total - mostrar))}
            </Button>
          </div>
        )}
      </div>

      <BlocoRecolhivel titulo="O que ficou de fora" resumo={`${n0(stats.sheetLines)} lançamentos na planilha, ${n0(stats.sheetNotes)} notas conferidas`}>
        <ParesRotuloValor
          disposicao="grade"
          pares={[
            { rotulo: "Postergados", valor: n0(stats.sheetPostponed) },
            { rotulo: "Sem número de nota ou estorno", valor: n0(stats.sheetWithoutNote) },
            { rotulo: "Sem valor no boleto ou sem CNPJ", valor: n0(stats.sheetIncomplete) },
            { rotulo: "De outra empresa na planilha", valor: n0(stats.sheetOtherCompany) },
            { rotulo: "NF-e comparadas", valor: n0(stats.xmlNotes) },
            { rotulo: "NF-e repetidas", valor: n0(stats.xmlDuplicates) },
            { rotulo: "NF-e para outro destinatário", valor: n0(stats.xmlOtherRecipient + stats.xmlOtherCnpjUnused) },
            { rotulo: "NF-e canceladas, sem cobrança", valor: n0(stats.xmlCancelled) },
            { rotulo: `NF-e sem cobrança há mais de ${settings.maxDays} dias`, valor: n0(r.expired.length) },
          ]}
        />
      </BlocoRecolhivel>

      <NotaDaCobranca nota={aberta} resultado={r} aoFechar={() => setAberta(null)} />
      <ConfirmDialog
        open={confirmar}
        title="Substituir a validação salva?"
        description={`Já existe uma validação salva desta empresa até ${formatDateBR(settings.periodEnd)}. Salvar agora fica no lugar dela.`}
        confirmLabel="Substituir"
        destructive={false}
        onConfirm={salvar}
        onCancel={() => setConfirmar(false)}
      />
    </div>
  );
}

function TabelaDeNotas({ notas, aoAbrir }: { notas: ResultNote[]; aoAbrir: (n: ResultNote) => void }) {
  return (
    <TabelaPadrao>
      <table className="w-full">
        <thead>
          <tr>
            <th className={COLUNA_PELO_CONTEUDO}>Nota</th>
            <th>Posto</th>
            <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
            <th className={COLUNA_PELO_CONTEUDO}>Abastecimento</th>
            <th className={COLUNA_PELO_CONTEUDO}>Emissão</th>
            <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Planilha</th>
            <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>NF-e</th>
            <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Diferença</th>
            <th>Observação</th>
          </tr>
        </thead>
        <tbody>
          {notas.map((n) => (
            <tr key={n.id}>
              <td className="whitespace-nowrap">
                <Button type="button" variant="link" size="sm" onClick={() => aoAbrir(n)} aria-label={`Abrir a nota ${n.sheet.number}`}>
                  {n.sheet.number}
                </Button>
              </td>
              <td>
                <TextoDaCelula>{n.xml?.issuerName || n.sheet.stationName || "—"}</TextoDaCelula>
                <span className="block text-micro text-fg-muted tabular-nums">{formatCnpj(n.sheet.stationCnpj)}</span>
              </td>
              <td>
                <Selo tom={TOM_DA_SITUACAO[n.category]}>
                  {ROTULO_NO_SELO[n.category]}
                  {n.groupNumber !== null && ` ${n.groupNumber}`}
                </Selo>
              </td>
              <td className="whitespace-nowrap tabular-nums">{dia(n.sheet.fuelDate)}</td>
              <td className="whitespace-nowrap tabular-nums">{dia(n.xml?.issueDate ?? null)}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{formatMoney(n.sheetAmount)}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{n.xmlAmount === null ? "—" : formatMoney(n.xmlAmount)}</td>
              <td className={`whitespace-nowrap text-right tabular-nums ${n.difference ? "text-warning-fg" : "text-fg-muted"}`}>{n.difference ? formatMoney(n.difference) : "—"}</td>
              <td>{n.note ? <TextoDaCelula linhas={2}>{n.note}</TextoDaCelula> : <span className="text-fg-muted">—</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TabelaPadrao>
  );
}

function TabelaDePendentes({ notas }: { notas: XmlNote[] }) {
  return (
    <TabelaPadrao>
      <table className="w-full">
        <thead>
          <tr>
            <th className={COLUNA_PELO_CONTEUDO}>Nota</th>
            <th>Emitente</th>
            <th className={COLUNA_PELO_CONTEUDO}>Emissão</th>
            <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Valor</th>
          </tr>
        </thead>
        <tbody>
          {notas.map((x) => (
            <tr key={x.key || `${x.issuerCnpj}-${x.series}-${x.number}`}>
              <td className="whitespace-nowrap tabular-nums">{x.number}</td>
              <td>
                <TextoDaCelula>{x.issuerName || "—"}</TextoDaCelula>
                <span className="block text-micro text-fg-muted tabular-nums">{formatCnpj(x.issuerCnpj)}</span>
              </td>
              <td className="whitespace-nowrap tabular-nums">{dia(x.issueDate)}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{formatMoney(x.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TabelaPadrao>
  );
}
