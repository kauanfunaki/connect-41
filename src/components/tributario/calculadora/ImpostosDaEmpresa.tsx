"use client";

// A parte da empresa no preço por item (17/12/2026, FUN-1434): o regime, os
// impostos de hoje e, no bloco recolhido, as premissas até 2033.

import { useId } from "react";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { citarFonte } from "@/lib/tributario/calculadora/cronograma";
import { FONTE_DO_IBS_ESTIMADO, PADRAO_DO_REGIME, type PerfilDigitado, type ProblemaDoPreco, type RegimeDoPreco } from "@/lib/tributario/calculadora/precoPorItem";
import { CampoDoPreco } from "./CampoDoPreco";

type CampoDeTexto = Exclude<keyof PerfilDigitado, "regime" | "simplesPorFora">;

export function ImpostosDaEmpresa({ perfil, onChange, problemas }: { perfil: PerfilDigitado; onChange: (p: PerfilDigitado) => void; problemas: ProblemaDoPreco[] }) {
  const id = useId();
  const simples = perfil.regime === "simples";
  const noDas = simples && !perfil.simplesPorFora;

  const campo = (chave: CampoDeTexto, rotulo: string, extra: { ajuda?: string; dica?: string; exemplo?: string } = {}) => (
    <CampoDoPreco
      id={`${id}-${chave}`}
      rotulo={rotulo}
      unidade="%"
      valor={perfil[chave]}
      onChange={(v) => onChange({ ...perfil, [chave]: v })}
      erro={problemas.find((p) => p.campo === chave)?.mensagem}
      {...extra}
    />
  );

  // Trocar o regime troca o PIS/Cofins junto: cada regime tem o seu.
  const trocarRegime = (regime: RegimeDoPreco) => onChange({ ...perfil, regime, ...PADRAO_DO_REGIME[regime] });

  return (
    <SecaoDaTela titulo="Impostos da empresa hoje" descricao="Valem para todos os itens. Um item diferente pode ter os próprios impostos.">
      <RadioGroup<RegimeDoPreco>
        legenda="Regime"
        valor={perfil.regime}
        onChange={trocarRegime}
        colunas="sm:grid-cols-3"
        opcoes={[
          { valor: "simples", rotulo: "Simples Nacional", descricao: "Paga tudo numa guia só, o DAS." },
          { valor: "presumido", rotulo: "Lucro Presumido", descricao: "PIS e Cofins de 3,65%, sem crédito." },
          { valor: "real", rotulo: "Lucro Real", descricao: "PIS e Cofins de 9,25%, com crédito." },
        ]}
      />

      {simples && (
        <RadioGroup<"das" | "fora">
          legenda="CBS e IBS a partir de 2027"
          valor={perfil.simplesPorFora ? "fora" : "das"}
          onChange={(v) => onChange({ ...perfil, simplesPorFora: v === "fora" })}
          colunas="sm:grid-cols-2"
          opcoes={[
            { valor: "das", rotulo: "Dentro do DAS", descricao: "O preço quase não muda. O cliente empresa aproveita pouco crédito." },
            { valor: "fora", rotulo: "Por fora do DAS", descricao: "A empresa usa o crédito das compras, e o cliente empresa aproveita o imposto todo." },
          ]}
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {simples ? (
          <>
            {campo("dasProduto", "DAS dos produtos", { ajuda: "A alíquota efetiva da sua faixa.", exemplo: "7,3" })}
            {campo("dasServico", "DAS dos serviços", { ajuda: "Produto e serviço têm tabelas diferentes.", exemplo: "11,2" })}
          </>
        ) : (
          <>
            {campo("pisCofins", "PIS e Cofins")}
            {campo("icms", "ICMS dos produtos", { ajuda: "A alíquota efetiva na venda." })}
            {campo("iss", "ISS dos serviços", { ajuda: "De 0% a 5%." })}
          </>
        )}
        {campo("aumentoDosCustos", "Aumento dos custos por ano", { ajuda: "Com 0, aparece só o efeito da reforma." })}
      </div>

      {!noDas && (
        <BlocoRecolhivel titulo="Premissas até 2033" resumo={`CBS ${perfil.cbsReferencia || "—"}%, IBS ${perfil.ibsReferencia || "—"}%`} classeDoConteudo="space-y-4 px-4 pb-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {campo("comprasPisCofins", "PIS e Cofins dentro das compras", {
              ajuda: "O que sai do preço do fornecedor em 2027.",
              dica: "É o imposto que está no preço do que a empresa compra e que ela não recupera hoje. Fornecedor no Lucro Presumido: 3,65%. No Lucro Real, até 9,25%. Empresa no Lucro Real já recupera: deixe 0.",
            })}
            {campo("cbsReferencia", "CBS de referência", { ajuda: "Usada de 2028 em diante. 2027 já é oficial." })}
            {campo("ibsReferencia", "IBS de referência", { ajuda: "Entra aos poucos a partir de 2029." })}
          </div>
          <NotaDeFonte>
            A CBS de 10,5% é a referência que o Senado aprovou para 2027; para os outros anos é estimativa. O IBS de 18,7% é a premissa do Comitê Gestor para
            projetar a arrecadação, não uma alíquota fixada:{" "}
            <a href={FONTE_DO_IBS_ESTIMADO.url} target="_blank" rel="noopener noreferrer" className="text-brand underline-offset-2 hover:underline">
              {citarFonte(FONTE_DO_IBS_ESTIMADO)}
            </a>
            .
          </NotaDeFonte>
        </BlocoRecolhivel>
      )}
    </SecaoDaTela>
  );
}
