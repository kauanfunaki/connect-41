"use client";

// Preço do serviço em 2027 (15/12/2026, MEL-1354), no desenho do Omie: a
// pessoa diz quanto cobra hoje e o ISS, escolhe manter o total ou aplicar um
// percentual, e vê lado a lado hoje, 2027 sem ajuste e 2027 com o ajuste.
// Bloco recolhível, fechado ao abrir a tela (regra de 08/10/2026), igual ao
// das alíquotas por ano. A conta é de `precoDoServico.ts`; a tela só mostra.
//
// Fica fora do <form> da calculadora: o Enter num destes campos não pode
// disparar o "Calcular" dos itens.

import { useId, useState } from "react";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Aviso } from "@/components/ui/Aviso";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { formatarReais } from "@/lib/format";
import { percentual } from "@/lib/tributario/calculadora/regras";
import { citarFonte, type FonteDaAliquota } from "@/lib/tributario/calculadora/cronograma";
import {
  ANO_DO_PRECO_DO_SERVICO,
  aliquotasDoAno,
  BASE_SEM_ISS,
  FIM_DO_PIS_COFINS,
  calcularPrecoDoServico,
  type CampoDoPreco,
  type ColunaDoPreco,
  type EntradaDoPreco,
  type ModoDoAjuste,
} from "@/lib/tributario/calculadora/precoDoServico";

const ANO = ANO_DO_PRECO_DO_SERVICO;
const DO_ANO = aliquotasDoAno(ANO).aliquotas;

function LinkDaFonte({ f }: { f: FonteDaAliquota }) {
  return (
    <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-brand underline-offset-2 hover:underline">
      {citarFonte(f)}
    </a>
  );
}

type Linha = { rotulo: string; valor: (c: ColunaDoPreco, hoje: boolean) => string; destaque?: boolean };

const LINHAS: Linha[] = [
  { rotulo: "Valor do serviço", valor: (c) => formatarReais(c.servico), destaque: true },
  { rotulo: "ISS (dentro do valor)", valor: (c) => formatarReais(c.iss) },
  { rotulo: "Base do IBS e da CBS (sem o ISS)", valor: (c, hoje) => (hoje || c.base === null ? "—" : formatarReais(c.base)) },
  { rotulo: "CBS", valor: (c, hoje) => (hoje ? "—" : formatarReais(c.cbs)) },
  { rotulo: "IBS", valor: (c, hoje) => (hoje ? "—" : formatarReais(c.ibs)) },
  { rotulo: "Total da nota", valor: (c) => formatarReais(c.total), destaque: true },
];

export function PrecoDoServico2027({ portal = false }: { portal?: boolean }) {
  const id = useId();
  const [entrada, setEntrada] = useState<EntradaDoPreco>({ valorHoje: "", iss: "5", modo: "manterTotal", percentual: "0" });
  const trocar = (campo: keyof EntradaDoPreco, valor: string) => setEntrada((e) => ({ ...e, [campo]: valor }));
  const r = calcularPrecoDoServico(entrada, ANO);
  const problemaDe = (campo: CampoDoPreco) => (r.situacao === "problemas" ? r.problemas.find((p) => p.campo === campo)?.mensagem : undefined);

  const quem = "quem contrata o serviço";
  const nomeDaColunaAjustada = entrada.modo === "manterTotal" ? `${ANO}, mantendo o total` : `${ANO}, com o percentual`;

  return (
    <BlocoRecolhivel titulo={`Preço do serviço em ${ANO}`} resumo="Quanto cobrar com o IBS e a CBS na nota" className="bg-surface shadow-xs" classeDoConteudo="flex flex-col gap-4 px-4 pb-4">
      <p className="text-ui text-fg-secondary">
        Em {ANO} a CBS e o IBS entram somados ao total da nota, fora do valor do serviço. Informe quanto você cobra hoje e veja quanto fica — e qual valor
        usar para manter o total.
      </p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <CampoForm label="Valor de hoje" htmlFor={`${id}-valor`} helper="Com o ISS dentro, como na nota de hoje." error={problemaDe("valorHoje")}>
          <Input
            id={`${id}-valor`}
            inputMode="decimal"
            autoComplete="off"
            prefix="R$"
            placeholder="1.000,00"
            value={entrada.valorHoje}
            onChange={(e) => trocar("valorHoje", e.target.value)}
            error={Boolean(problemaDe("valorHoje"))}
            aria-invalid={Boolean(problemaDe("valorHoje")) || undefined}
          />
        </CampoForm>
        <CampoForm label="ISS" htmlFor={`${id}-iss`} helper="A alíquota do município, de 0% a 5%." error={problemaDe("iss")}>
          <Input
            id={`${id}-iss`}
            inputMode="decimal"
            autoComplete="off"
            suffix="%"
            placeholder="5"
            value={entrada.iss}
            onChange={(e) => trocar("iss", e.target.value)}
            error={Boolean(problemaDe("iss"))}
            aria-invalid={Boolean(problemaDe("iss")) || undefined}
          />
        </CampoForm>
        <CampoForm label="Ajuste" htmlFor={`${id}-modo`} className={entrada.modo === "percentual" ? "" : "lg:col-span-2"}>
          <SegmentedControl<ModoDoAjuste>
            label="Ajuste do preço"
            larguraCheia
            tone="brand"
            active={entrada.modo}
            onChange={(m) => trocar("modo", m)}
            items={[
              { key: "manterTotal", label: "Manter o total de hoje" },
              { key: "percentual", label: "Aplicar um percentual" },
            ]}
          />
        </CampoForm>
        {entrada.modo === "percentual" && (
          <CampoForm label="Percentual" htmlFor={`${id}-percentual`} helper="Sobre o valor de hoje. Negativo é desconto." error={problemaDe("percentual")}>
            <Input
              id={`${id}-percentual`}
              inputMode="decimal"
              autoComplete="off"
              suffix="%"
              placeholder="0"
              value={entrada.percentual}
              onChange={(e) => trocar("percentual", e.target.value)}
              error={Boolean(problemaDe("percentual"))}
              aria-invalid={Boolean(problemaDe("percentual")) || undefined}
            />
          </CampoForm>
        )}
      </div>

      {r.situacao === "vazio" && <p className="text-ui text-fg-muted">Informe o valor de hoje para ver as três colunas.</p>}

      {r.situacao === "aConfirmar" && (
        <Aviso tom="atencao">
          As alíquotas de {r.ano} ainda não foram fixadas ({r.faltando.join(", ")}: a confirmar). A conta aparece quando o número oficial sair.
        </Aviso>
      )}

      {r.situacao === "calculado" && (
        <>
          <div aria-live="polite">
            <TabelaPadrao>
              <table className="w-full min-w-140">
                <caption className="sr-only">Preço do serviço hoje, em {ANO} sem ajuste e em {ANO} com o ajuste</caption>
                <thead>
                  <tr>
                    <th className="c41-a-esquerda" scope="col">
                      <span className="sr-only">Valor</span>
                    </th>
                    <th scope="col">Hoje</th>
                    <th scope="col">{ANO} sem ajuste</th>
                    <th scope="col" className="bg-selected-bg">
                      {nomeDaColunaAjustada}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {LINHAS.map((l) => (
                    <tr key={l.rotulo} className="border-b border-border">
                      <th scope="row" className={`c41-a-esquerda text-ui ${l.destaque ? "font-semibold text-fg" : "font-normal text-fg-secondary"}`}>
                        {l.rotulo}
                      </th>
                      <td className={`tabular-nums ${l.destaque ? "font-semibold" : ""}`}>{l.valor(r.hoje, true)}</td>
                      <td className={`tabular-nums ${l.destaque ? "font-semibold" : ""}`}>{l.valor(r.semAjuste, false)}</td>
                      <td className={`bg-selected-bg tabular-nums ${l.destaque ? "font-semibold text-brand" : ""}`}>{l.valor(r.comAjuste, false)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          </div>

          <Aviso tom={r.diferencaParaOCliente > 0.01 ? "atencao" : "info"}>
            {Math.abs(r.diferencaParaOCliente) < 0.005 ? (
              <>
                Para {quem} pagar o mesmo total de hoje ({formatarReais(r.hoje.total)}), o valor do serviço na nota passa a ser{" "}
                <strong>{formatarReais(r.comAjuste.servico)}</strong>; a CBS e o IBS ({formatarReais(r.comAjuste.cbs + r.comAjuste.ibs)}) completam o total.
              </>
            ) : Math.abs(r.diferencaParaOCliente) <= 0.01 && entrada.modo === "manterTotal" ? (
              <>
                O valor do serviço passa a ser <strong>{formatarReais(r.comAjuste.servico)}</strong>. Nenhum valor fecha no centavo exato: o total fica{" "}
                {formatarReais(r.comAjuste.total)}, 1 centavo de diferença pelo arredondamento.
              </>
            ) : r.diferencaParaOCliente > 0 ? (
              <>
                Com o ajuste, {quem} paga <strong>{formatarReais(r.diferencaParaOCliente)} a mais</strong> que hoje: total de {formatarReais(r.comAjuste.total)}.
              </>
            ) : (
              <>
                Com o ajuste, {quem} paga <strong>{formatarReais(-r.diferencaParaOCliente)} a menos</strong> que hoje: total de {formatarReais(r.comAjuste.total)}.
              </>
            )}
          </Aviso>
        </>
      )}

      <Aviso tom="info">
        Em {ANO} o PIS e a Cofins deixam de existir: não descontam mais do que você recebe. A CSLL e o IRPJ continuam como hoje.
        {portal && " Antes de mudar preço, nota ou contrato, fale com a equipe do escritório."}
      </Aviso>

      <NotaDeFonte>
        Simulação com as alíquotas-padrão de {ANO}
        {DO_ANO ? ` (CBS ${percentual(DO_ANO.cbs, "duasCasas")} e IBS ${percentual(DO_ANO.ibs, "duasCasas")})` : ""}, antes das reduções da classificação
        (60%, 30% ou zero). A base do IBS e da CBS não inclui o ISS: <LinkDaFonte f={BASE_SEM_ISS} />. Alíquotas:{" "}
        {DO_ANO &&
          DO_ANO.fontes.map((f, i) => (
            <span key={f.norma}>
              {i > 0 && " · "}
              <LinkDaFonte f={f} />
            </span>
          ))}
        . Fim do PIS e da Cofins: <LinkDaFonte f={FIM_DO_PIS_COFINS} />. Valores arredondados ao centavo; o IBS soma o estadual e o municipal.
      </NotaDeFonte>
    </BlocoRecolhivel>
  );
}
