"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Ruler, Split } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { CampoForm } from "@/components/ui/CampoForm";
import { FormFooter } from "@/components/ui/FormFooter";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { anotarProcedenciaDaRegra } from "@/app/(app)/sped-fiscal/questoes-actions";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Selo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import { filtrarDePara, resumoDasRegras, type DefinicaoDeCfop, type RegraFiscal } from "@/lib/fiscal/sped/regras";

const NUMERO = new Intl.NumberFormat("pt-BR");
const DIA = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

/**
 * Aba De-Para CFOP (fase 4, desenho B): a busca e a tabela Definição,
 * Descrição e CFOPs. Só leitura: o de-para é o da escrituração local.
 */
export function DeParaCfop({ definicoes }: { definicoes: DefinicaoDeCfop[] }) {
  const [busca, setBusca] = useState("");
  const visiveis = filtrarDePara(definicoes, busca);
  return <CascoDaTabela
    contagem={contarItens(visiveis.length, "definição", "definições")}
    busca={<CampoDeBusca compact aria-label="Filtrar o De-Para CFOP" placeholder="Filtrar por CFOP, definição ou descrição…" className="w-80 max-w-full" value={busca} onChange={(e) => setBusca(e.target.value)} />}
  >
    <TabelaFiscal
      vazio="Nenhuma definição com esse CFOP ou texto."
      descricaoVazio="Confira o número do CFOP ou procure por uma palavra da descrição."
      colunas={["Definição", "Descrição", "CFOPs"]}
      linhas={visiveis.map((d) => ({ id: d.definicao, celulas: [
        <strong key="d" className="font-semibold tabular-nums">{d.definicao}</strong>,
        <span key="t" className="block max-w-md break-words">{d.descricao}</span>,
        <span key="c" className="block max-w-sm break-words tabular-nums">{d.cfops.join(", ")}</span>,
      ] }))}
    />
  </CascoDaTabela>;
}

/** A procedência: o texto dela, ou o selo de que falta. */
function Procedencia({ regra }: { regra: RegraFiscal }) {
  if (!regra.procedencia?.trim()) return <Selo tom="atencao">sem procedência</Selo>;
  const quem = regra.anotacao ? `${regra.anotacao.por}, ${DIA.format(new Date(regra.anotacao.em))}` : null;
  return <span className="flex flex-col items-center gap-1">
    <Selo tom="sucesso">com procedência</Selo>
    <TextoDaCelula largura="max-w-48" title={[regra.procedencia, regra.anotacao?.observacao].filter(Boolean).join(" · ")}>{regra.procedencia}</TextoDaCelula>
    {quem && <span className="text-helper text-fg-muted">{quem}</span>}
  </span>;
}

/**
 * "Anotar" de uma linha (05/12/2026, MIG-1056): a janela pequena com a
 * procedência e a observação. Em branco, tira a anotação. Quem anota é o
 * usuário logado.
 */
function AnotarProcedencia({ regra }: { regra: RegraFiscal }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [fonte, setFonte] = useState("");
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState<{ texto: string; campos?: Record<string, string> } | null>(null);
  const [pendente, startTransition] = useTransition();
  const abrir = () => { setFonte(regra.anotacao?.fonte ?? ""); setObservacao(regra.anotacao?.observacao ?? ""); setErro(null); setAberto(true); };
  const gravar = () => startTransition(async () => {
    const r = await anotarProcedenciaDaRegra({ chave: regra.id, fonte, observacao });
    if (!r.ok) { setErro({ texto: r.mensagem, campos: r.campos }); return; }
    setAberto(false);
    router.refresh();
  });
  return <>
    <Button size="xs" variant="secondary" onClick={abrir}>Anotar</Button>
    <Modal open={aberto} title={`Procedência · ${regra.tipo} ${regra.chave}`} onClose={() => setAberto(false)}>
      {aberto && <form onSubmit={(e) => { e.preventDefault(); gravar(); }} className="space-y-4">
        <CampoForm label="Procedência" htmlFor="procedencia-fonte" error={erro?.campos?.fonte} dica="Artigo, parecer, consulta ou decisão do fiscal, com a data. Em branco, a anotação sai.">
          <Textarea id="procedencia-fonte" rows={3} maxLength={2000} value={fonte} onChange={(e) => setFonte(e.target.value)} autoFocus />
        </CampoForm>
        <CampoForm label="Observação" htmlFor="procedencia-observacao" error={erro?.campos?.observacao}>
          <Input id="procedencia-observacao" maxLength={500} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
        </CampoForm>
        <FormFooter pending={pendente} pendingLabel="Gravando…" submitLabel="Gravar" onCancel={() => setAberto(false)} erro={erro?.texto} />
      </form>}
    </Modal>
  </>;
}

/**
 * Aba Regras (fase 4, desenho B): os números e a tabela Tipo, Chave,
 * Resultado, Descrição e Procedência. Só leitura, menos o "Anotar" da
 * procedência (`anotar`: quem age no módulo, com a tabela no banco).
 */
export function RegrasFiscais({ regras, anotar = false }: { regras: RegraFiscal[]; anotar?: boolean }) {
  const resumo = resumoDasRegras(regras);
  return <div className="space-y-5">
    <FaixaDeTotais itens={[
      { rotulo: "Regras", valor: NUMERO.format(resumo.regras), icone: <Ruler /> },
      { rotulo: "Sem procedência", valor: NUMERO.format(resumo.semProcedencia), icone: <CircleAlert />, tom: resumo.semProcedencia ? "text-warning-fg" : undefined },
      { rotulo: "Chaves ambíguas", valor: NUMERO.format(resumo.ambiguas), icone: <Split />, tom: resumo.ambiguas ? "text-danger" : undefined, detalhe: resumo.ambiguas ? "CFOP em mais de uma definição" : undefined },
    ]} />
    <CascoDaTabela contagem={contarItens(regras.length, "regra", "regras")}>
      <TabelaFiscal
        vazio="Nenhuma regra fiscal."
        descricaoVazio="O de-para e o desempate da escrituração estão vazios."
        colunas={["Tipo", "Chave", "Resultado", "Descrição", "Procedência", ...(anotar ? ["Ações"] : [])]}
        linhas={regras.map((r) => ({ id: r.id, celulas: [
          r.tipo,
          <span key="k" className="tabular-nums">{r.chave}</span>,
          r.ambigua.length ? <Selo key="r" tom="perigo" dica="O CFOP cai em mais de uma definição; o desempate por NCM ou o padrão decide">{r.resultado}</Selo> : <span key="r" className="tabular-nums">{r.resultado}</span>,
          <span key="d" className="block max-w-md break-words">{r.descricao}</span>,
          <Procedencia key="p" regra={r} />,
          ...(anotar ? [<AnotarProcedencia key="a" regra={r} />] : []),
        ] }))}
      />
    </CascoDaTabela>
  </div>;
}
