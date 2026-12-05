"use client";

import { useState } from "react";
import { CircleAlert, Ruler, Split } from "lucide-react";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Selo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import { filtrarDePara, resumoDasRegras, type DefinicaoDeCfop, type RegraFiscal } from "@/lib/fiscal/sped/regras";

const NUMERO = new Intl.NumberFormat("pt-BR");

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
  return <span className="flex flex-col items-center gap-1"><Selo tom="sucesso">com procedência</Selo><TextoDaCelula largura="max-w-48">{regra.procedencia}</TextoDaCelula></span>;
}

/**
 * Aba Regras (fase 4, desenho B): os números e a tabela Tipo, Chave,
 * Resultado, Descrição e Procedência. Só leitura; a anotação da procedência
 * espera um lugar para ser gravada.
 */
export function RegrasFiscais({ regras }: { regras: RegraFiscal[] }) {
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
        colunas={["Tipo", "Chave", "Resultado", "Descrição", "Procedência"]}
        linhas={regras.map((r) => ({ id: r.id, celulas: [
          r.tipo,
          <span key="k" className="tabular-nums">{r.chave}</span>,
          r.ambigua.length ? <Selo key="r" tom="perigo" dica="O CFOP cai em mais de uma definição; o desempate por NCM ou o padrão decide">{r.resultado}</Selo> : <span key="r" className="tabular-nums">{r.resultado}</span>,
          <span key="d" className="block max-w-md break-words">{r.descricao}</span>,
          <Procedencia key="p" regra={r} />,
        ] }))}
      />
    </CascoDaTabela>
  </div>;
}
