"use client";

import { useState } from "react";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { CampoMes } from "@/components/ui/CampoMes";
import { Checkbox } from "@/components/ui/Checkbox";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { GradeEditavel, type ColunaDaGrade } from "@/components/ui/GradeEditavel";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";

export type TipoDaTabela = "INSS" | "IRRF" | "SALARIO_MINIMO" | "SALARIO_FAMILIA";

/**
 * A vigente de cada tabela no texto dos campos ("1.621,00"), para a janela
 * começar com ela copiada (TAB2). As faixas no texto das ações: uma por linha,
 * as células com "; ".
 */
export type VigentesDasTabelas = {
  INSS: { faixas: string } | null;
  IRRF: {
    faixas: string;
    deducaoDependente: string;
    descontoSimplificado: string;
    minimoRetencao: string;
    reducao: { isentoAte: string; reducaoMaxima: string; ate: string; constante: string; fator: string; noDecimo: boolean } | null;
  } | null;
  SALARIO_MINIMO: { valor: string } | null;
  SALARIO_FAMILIA: { limite: string; cota: string } | null;
};

const COLUNAS_DO_INSS: readonly ColunaDaGrade[] = [
  { rotulo: "Até", modo: "decimal", prefixo: "R$", exemplo: "1.621,00" },
  { rotulo: "Alíquota", modo: "decimal", sufixo: "%", exemplo: "7,5" },
];
const COLUNAS_DO_IRRF: readonly ColunaDaGrade[] = [
  { rotulo: "Até", modo: "decimal", prefixo: "R$", exemplo: "2.428,80" },
  { rotulo: "Alíquota", modo: "decimal", sufixo: "%", exemplo: "0" },
  { rotulo: "Dedução", modo: "decimal", prefixo: "R$", exemplo: "0,00" },
];

/**
 * Os campos de "+ Gravar tabela do escritório" (09/12/2026, MEL-1280, escolhas
 * TAB2 e X15 da página de opções do DP), dentro da janela do DP (`ModalDoDp2`,
 * com o rodapé padrão). Era um formulário sempre aberto no fim da tela Tabelas
 * oficiais, com as faixas numa caixa de texto "uma por linha; separadas por
 * ;". Agora as faixas vão na grade editável (colar do Excel cai nela), e a
 * vigente vem copiada para editar. Só os campos do tipo escolhido aparecem; a
 * ação continua a mesma (`salvarTabelaAction`).
 */
export function CamposDaTabela({ vigentes, tipoInicial = "INSS" }: { vigentes: VigentesDasTabelas; tipoInicial?: TipoDaTabela }) {
  const [tipo, setTipo] = useState<TipoDaTabela>(tipoInicial);
  const irrf = vigentes.IRRF;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoForm label="Tabela" htmlFor="tipo">
          <Select id="tipo" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoDaTabela)}>
            <option value="INSS">INSS do empregado</option>
            <option value="IRRF">IRRF mensal</option>
            <option value="SALARIO_MINIMO">Salário mínimo</option>
            <option value="SALARIO_FAMILIA">Salário-família</option>
          </Select>
        </CampoForm>
        <CampoForm label="Vale a partir de" htmlFor="vigencia" required dica="Na mesma competência, a do escritório vale no lugar da da lei.">
          <CampoMes id="vigencia" name="vigencia" required />
        </CampoForm>
      </div>

      {tipo === "INSS" && (
        <div className="mt-4">
          <p className="text-label font-medium text-fg mb-2">Faixas</p>
          <GradeEditavel key="INSS" name="faixas" rotulo="Faixas do INSS" colunas={COLUNAS_DO_INSS} valor={vigentes.INSS?.faixas ?? ""} />
          <p className="text-helper text-fg-muted mt-1">A última faixa é o teto.</p>
        </div>
      )}

      {tipo === "IRRF" && (
        <>
          <div className="mt-4">
            <p className="text-label font-medium text-fg mb-2">Faixas</p>
            <GradeEditavel key="IRRF" name="faixas" rotulo="Faixas do IRRF" colunas={COLUNAS_DO_IRRF} valor={irrf?.faixas ?? ""} />
            <p className="text-helper text-fg-muted mt-1">Na última faixa, deixe o “Até” vazio: vale para o que passar da anterior.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3 mt-4">
            <CampoForm label="Dedução por dependente" htmlFor="deducaoDependente">
              <CampoComMascara id="deducaoDependente" name="deducaoDependente" mascara="dinheiro" defaultValue={irrf?.deducaoDependente ?? "189,59"} />
            </CampoForm>
            <CampoForm label="Desconto simplificado" htmlFor="descontoSimplificado">
              <CampoComMascara id="descontoSimplificado" name="descontoSimplificado" mascara="dinheiro" defaultValue={irrf?.descontoSimplificado ?? "607,20"} />
            </CampoForm>
            <CampoForm label="Mínimo para reter" htmlFor="minimoRetencao">
              <CampoComMascara id="minimoRetencao" name="minimoRetencao" mascara="dinheiro" defaultValue={irrf?.minimoRetencao ?? "10,00"} />
            </CampoForm>
          </div>
          {/* A redução da Lei 15.270 é rara de mudar: recolhida, com o resumo (X8). */}
          <BlocoRecolhivel className="mt-4" titulo="Redução da Lei 15.270" resumo={irrf?.reducao ? `zera até R$ ${irrf.reducao.isentoAte}` : "sem redução"}>
            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
              <CampoForm label="Isento até" htmlFor="reducaoIsentoAte" dica="Vazio: a tabela não tem redução.">
                <CampoComMascara id="reducaoIsentoAte" name="reducaoIsentoAte" mascara="dinheiro" defaultValue={irrf?.reducao?.isentoAte ?? ""} placeholder="5.000,00" />
              </CampoForm>
              <CampoForm label="Redução máxima" htmlFor="reducaoMaxima">
                <CampoComMascara id="reducaoMaxima" name="reducaoMaxima" mascara="dinheiro" defaultValue={irrf?.reducao?.reducaoMaxima ?? ""} placeholder="312,89" />
              </CampoForm>
              <CampoForm label="Reduz até" htmlFor="reducaoAte">
                <CampoComMascara id="reducaoAte" name="reducaoAte" mascara="dinheiro" defaultValue={irrf?.reducao?.ate ?? ""} placeholder="7.350,00" />
              </CampoForm>
              <CampoForm label="Constante" htmlFor="reducaoConstante" dica="Da conta da redução parcial: constante − fator × rendimentos.">
                <CampoComMascara id="reducaoConstante" name="reducaoConstante" mascara="dinheiro" defaultValue={irrf?.reducao?.constante ?? ""} placeholder="978,62" />
              </CampoForm>
              <CampoForm label="Fator" htmlFor="reducaoFator" dica="O multiplicador dos rendimentos na redução parcial.">
                <CampoComMascara id="reducaoFator" name="reducaoFator" mascara="decimal" casas={6} maxDigitos={1} defaultValue={irrf?.reducao?.fator ?? ""} placeholder="0,133145" />
              </CampoForm>
            </div>
            <div className="mt-3">
              <Checkbox id="reducaoNoDecimo" name="reducaoNoDecimo" label="A redução vale também para o 13º" defaultChecked={irrf?.reducao?.noDecimo ?? false} />
            </div>
          </BlocoRecolhivel>
        </>
      )}

      {tipo === "SALARIO_MINIMO" && (
        <CampoForm label="Valor" htmlFor="valor" className="mt-4">
          <CampoComMascara id="valor" name="valor" mascara="dinheiro" defaultValue={vigentes.SALARIO_MINIMO?.valor ?? ""} />
        </CampoForm>
      )}

      {tipo === "SALARIO_FAMILIA" && (
        <div className="grid gap-4 sm:grid-cols-2 mt-4">
          <CampoForm label="Remuneração até" htmlFor="limite">
            <CampoComMascara id="limite" name="limite" mascara="dinheiro" defaultValue={vigentes.SALARIO_FAMILIA?.limite ?? ""} />
          </CampoForm>
          <CampoForm label="Cota por filho" htmlFor="cota">
            <CampoComMascara id="cota" name="cota" mascara="dinheiro" defaultValue={vigentes.SALARIO_FAMILIA?.cota ?? ""} />
          </CampoForm>
        </div>
      )}

      <CampoForm label="Fundamento" htmlFor="observacao" className="mt-4" dica="A portaria ou a lei, para quem conferir depois.">
        <Input id="observacao" name="observacao" maxLength={500} />
      </CampoForm>
    </>
  );
}
