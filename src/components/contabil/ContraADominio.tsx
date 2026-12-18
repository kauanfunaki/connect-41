"use client";
// O passo 1 do SPED Generator, aba "Contra a Domínio" (18/12/2026, MIG-1085,
// desenho B): as nossas entradas contra o SPED da Domínio e o relatório de
// entradas dela, que sobem por aqui no lugar do script da TI.
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { Selo } from "@/components/ui/Selo";
import { Aviso } from "@/components/ui/Aviso";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/useConfirm";
import { TabelaContabil } from "./TabelaContabil";
import { moeda } from "@/lib/financeiro/formato";
import { formatInstantDateTime } from "@/lib/format";
import type { ArquivoDaDominioNaTela, PainelDoContabil } from "@/lib/contabil/servidor";
import { removerArquivoDaDominio, salvarInclusaoDaDominio, type ResultadoDoContabil } from "@/app/(app)/sped-contabil/actions";

type Recorte = "so_nosso" | "sped" | "relatorio" | "so_dominio";
const mesBr = (aaaamm: string) => aaaamm.split("-").reverse().join("/");
const dataBr = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "—");

export function ContraADominio({ painel: p, empresaId, mes, podeAgir, permiteExcluir }: { painel: PainelDoContabil; empresaId: string; mes: string; podeAgir: boolean; permiteExcluir: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const { dialog, requestConfirm } = useConfirm();
  const [recorte, setRecorte] = useState<Recorte | null>(null);
  const d = p.dominio;
  const resultado = (r: ResultadoDoContabil) => { if (r.ok) { toast.success(r.mensagem); router.refresh(); } else toast.error(r.erro); };
  const daOrigem = (o: "sped" | "relatorio" | undefined) => p.entradas.filter((e) => d.origem[e.chave] === o);
  const soNosso = p.entradas.filter((e) => !d.origem[e.chave]);
  const soma = (l: { centavos: number }[]) => moeda(l.reduce((s, x) => s + x.centavos, 0));
  const linhas: { chave: Recorte; nome: string; qtd: number; valor: string; atencao?: boolean }[] = [
    { chave: "so_nosso", nome: "Só no Connect — a Domínio não tem", qtd: soNosso.length, valor: soma(soNosso) },
    { chave: "sped", nome: "Nos dois — casado pela chave do SPED dela", qtd: daOrigem("sped").length, valor: soma(daOrigem("sped")) },
    { chave: "relatorio", nome: "No relatório de entradas dela — casado por número, série e valor", qtd: daOrigem("relatorio").length, valor: soma(daOrigem("relatorio")) },
    { chave: "so_dominio", nome: "Só na Domínio — investigar", qtd: d.soDominio.length, valor: soma(d.soDominio), atencao: d.soDominio.length > 0 },
  ];
  const lista = recorte === "so_dominio"
    ? d.soDominio.map((x) => ({ id: x.chave, celulas: [`${x.numero}${x.serie ? "/" + x.serie : ""}`, x.fornecedor || "—", x.cfop || "—", dataBr(x.data), moeda(x.centavos)] }))
    : recorte ? (recorte === "so_nosso" ? soNosso : daOrigem(recorte)).map((e) => ({ id: e.chave, celulas: [`${e.tipo} ${e.numero}`, e.nome || e.cnpj, e.cfops.join(", ") || "—", dataBr(e.data), moeda(e.centavos)] }))
    : [];
  return <div className="space-y-4 min-w-0">
    <div className="grid gap-3 md:grid-cols-2">
      <ArquivoDaDominio titulo="SPED da Domínio" tipo="sped" arquivo={d.sped} vazio={`Sem o SPED de ${mesBr(mes)}.`} descricao={(a) => `${a.nome} · ${a.documentos} nota(s) de entrada · enviado em ${formatInstantDateTime(new Date(a.enviadoEm))}`} aceita=".txt,.zip" empresaId={empresaId} podeAgir={podeAgir} remover={permiteExcluir ? (a) => requestConfirm({ title: "Remover o SPED da Domínio?", description: "As notas dele deixam de contar como já na Domínio.", confirmLabel: "Remover", destructive: true }, async () => { const r = await removerArquivoDaDominio({ empresa: empresaId, id: a.id }); if (!r.ok) throw new Error(r.erro); resultado(r); }) : undefined} />
      <ArquivoDaDominio titulo="Relatório de entradas" tipo="entradas" arquivo={d.relatorio} vazio="Nenhum relatório de entradas enviado para este estabelecimento." descricao={(a) => `${mesBr(a.de)} a ${mesBr(a.ate)} · ${a.documentos} nota(s) · último envio: ${a.nome}, em ${formatInstantDateTime(new Date(a.enviadoEm))}`} aceita=".xlsx,.csv" empresaId={empresaId} podeAgir={podeAgir} remover={permiteExcluir ? (a) => requestConfirm({ title: "Remover o último relatório de entradas?", description: "As notas que vieram dele deixam de contar como já na Domínio.", confirmLabel: "Remover", destructive: true }, async () => { const r = await removerArquivoDaDominio({ empresa: empresaId, id: a.id }); if (!r.ok) throw new Error(r.erro); resultado(r); }) : undefined} />
    </div>
    {!d.incluirOQueADominioTem && !d.sped && !d.relatorio && <Aviso tom="atencao">Sem o SPED da Domínio deste mês e sem o relatório de entradas, não dá para saber o que ela já tem: tudo o que tem de-para sobe, e pode duplicar lá.</Aviso>}
    {d.incluirOQueADominioTem && <p className="text-helper text-fg-secondary">Tudo o que tem de-para sobe, como no SPED Generator; a comparação é só para conferir. Para deixar de fora o que a Domínio já tem, desmarque abaixo.</p>}
    <div className="flex flex-wrap items-center gap-3">
      {p.conta.fecha ? <Selo tom="sucesso">A conta fecha</Selo> : <Selo tom="perigo">A conta não fecha</Selo>}
      {podeAgir
        ? <Checkbox label="Subir também o que a Domínio já tem" checked={d.incluirOQueADominioTem} disabled={pendente} onChange={(e) => { const incluir = e.target.checked; iniciar(async () => resultado(await salvarInclusaoDaDominio({ empresa: empresaId, incluir }))); }} />
        : <span className="text-helper text-fg-secondary">{d.incluirOQueADominioTem ? "O que a Domínio já tem sobe também." : "O que a Domínio já tem fica fora dos lançamentos."}</span>}
    </div>
    <TabelaContabil local colunas={["Situação", "Documentos", "Valor", ""]} linhas={linhas.map((l) => ({ id: l.chave, celulas: [l.nome, l.atencao ? <Selo key="q" tom="atencao">{String(l.qtd)}</Selo> : String(l.qtd), l.valor, l.qtd > 0 && <Button key="ver" size="xs" variant={recorte === l.chave ? "secondary" : "ghost"} onClick={() => setRecorte(recorte === l.chave ? null : l.chave)}>{recorte === l.chave ? "Fechar" : l.atencao ? `Ver as ${l.qtd}` : "Ver"}</Button>] }))} />
    {recorte && <section aria-label={linhas.find((l) => l.chave === recorte)?.nome} className="space-y-2">
      <h3 className="text-card-title font-semibold">{linhas.find((l) => l.chave === recorte)?.nome}</h3>
      <TabelaContabil local pesquisar colunas={["Documento", "Fornecedor", "CFOP", "Data", "Valor"]} linhas={lista} />
    </section>}
    {dialog}
  </div>;
}

function ArquivoDaDominio({ titulo, tipo, arquivo, vazio, descricao, aceita, empresaId, podeAgir, remover }: { titulo: string; tipo: "sped" | "entradas"; arquivo: ArquivoDaDominioNaTela | null; vazio: string; descricao: (a: ArquivoDaDominioNaTela) => string; aceita: string; empresaId: string; podeAgir: boolean; remover?: (a: ArquivoDaDominioNaTela) => void }) {
  const router = useRouter();
  const toast = useToast();
  const [enviando, setEnviando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  async function enviar(lista: FileList | null) {
    const f = lista?.[0];
    if (!f) return;
    setEnviando(true);
    const dados = new FormData();
    dados.set("empresa", empresaId); dados.set("tipo", tipo); dados.set("arquivo", f);
    try {
      const resposta = await fetch("/api/contabil/dominio", { method: "POST", body: dados });
      const corpo = await resposta.json().catch(() => ({})) as { ok?: boolean; mensagem?: string; erro?: string };
      if (corpo.ok) { toast.success(corpo.mensagem ?? "Arquivo lido."); router.refresh(); }
      else toast.error(corpo.erro ?? (resposta.status === 413 ? "Arquivo grande demais para um envio." : "Falha no envio."));
    } catch {
      toast.error("Falha de rede no envio.");
    } finally {
      setEnviando(false);
      if (entrada.current) entrada.current.value = "";
    }
  }
  return <Card className="p-4 space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-card-title font-semibold">{titulo}</h3>
      {arquivo ? <Selo tom="sucesso">Enviado</Selo> : <Selo>Não enviado</Selo>}
    </div>
    <p className="text-helper text-fg-secondary break-words">{arquivo ? descricao(arquivo) : vazio}</p>
    {podeAgir && <div className="flex flex-wrap gap-2">
      <input ref={entrada} type="file" accept={aceita} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => enviar(e.target.files)} />
      <Button size="sm" variant="secondary" loading={enviando} onClick={() => entrada.current?.click()}><Upload size={14} aria-hidden />{arquivo ? "Enviar de novo" : tipo === "sped" ? "Enviar o SPED da Domínio" : "Enviar o relatório de entradas"}</Button>
      {arquivo && remover && <Button size="sm" variant="ghost" onClick={() => remover(arquivo)}>Remover</Button>}
    </div>}
  </Card>;
}
