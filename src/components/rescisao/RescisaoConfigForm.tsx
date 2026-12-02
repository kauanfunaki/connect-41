"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AjudaDoCampo, CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Checkbox } from "@/components/ui/Checkbox";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { gruposDeVerbas } from "@/lib/rescisaoChecklist";
import { contagemDoBloco, marcarGrupo, quantosNoConjunto } from "@/lib/listaEmBlocos";
import type { RescisaoConfig, OrigemCampo } from "@/lib/rescisao/config";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { Card } from "@/components/ui/Card";
import { FormFooter } from "@/components/ui/FormFooter";

export type RescisaoConfigState = { error: string } | null;

type Props = {
  action: (prev: RescisaoConfigState, form: FormData) => Promise<RescisaoConfigState>;
  /** Valores efetivos hoje (já resolvidos). */
  valores: RescisaoConfig;
  /** De onde cada valor veio — só é exibido no nível empresa. */
  origem?: Record<keyof RescisaoConfig, OrigemCampo>;
  /** true = tela da empresa (campos podem herdar). */
  nivelEmpresa: boolean;
  canEdit: boolean;
};

const GRAU_OPTIONS = [
  { value: "NENHUM", label: "Nenhum" },
  { value: "MINIMO", label: "Mínimo (10%)" },
  { value: "MEDIO", label: "Médio (20%)" },
  { value: "MAXIMO", label: "Máximo (40%)" },
];

const BASE_INSALUBRIDADE_OPTIONS = [
  { value: "SALARIO_MINIMO", label: "Salário mínimo" },
  { value: "SALARIO_BASE", label: "Salário base do colaborador" },
  { value: "PISO_CATEGORIA", label: "Piso da categoria" },
];

const MEDIA_BASE_OPTIONS = [
  { value: "PERIODO_AQUISITIVO", label: "Período aquisitivo" },
  { value: "ANO_CIVIL", label: "Ano civil" },
  { value: "ULTIMOS_N_MESES", label: "Últimos N meses" },
];

const ORIGEM_LABEL: Record<OrigemCampo, string> = {
  PADRAO_LEGAL: "padrão legal",
  TENANT: "padrão do escritório",
  EMPRESA: "definido nesta empresa",
};

export function RescisaoConfigForm({ action, valores, origem, nivelEmpresa, canEdit }: Props) {
  const [state, formAction, isPending] = useActionState(action, null);

  // Sem isso a herança se perde na prática: o usuário abre a tela da empresa e
  // não sabe o que está vindo do padrão do escritório.
  const heranca = (campo: keyof RescisaoConfig) =>
    nivelEmpresa && origem ? `Origem: ${ORIGEM_LABEL[origem[campo]]}` : undefined;

  return (
    // MEL-944 (02/12/2026): sai o `SecaoDeConfiguracao` (ícone, título e
    // parágrafo numa coluna à esquerda) e entra o padrão comum de configuração:
    // um cartão por bloco, o título dentro com a explicação no "?", os campos
    // embaixo e o FormFooter no fim. Um salvar só, como antes.
    <form action={formAction} className="flex flex-col gap-4">
      {state?.error && (
        <Aviso>{state.error}</Aviso>
      )}

      <BlocoDaRescisao
        titulo="Adicionais"
        dica="Os percentuais são fixos em lei — o que varia por empresa é o grau apurado no laudo e a incidência."
      >
        <FieldGrid>
          <CampoForm label="Grau de insalubridade" htmlFor="insalubridadeGrau" helper={heranca("insalubridadeGrau")}>
            <Select id="insalubridadeGrau" name="insalubridadeGrau" defaultValue={valores.insalubridadeGrau} disabled={!canEdit}>
              {GRAU_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </Select>
          </CampoForm>

          <CampoForm
            label="Base da insalubridade"
            htmlFor="insalubridadeBase"
            helper={heranca("insalubridadeBase")}
            dica="A Súmula Vinculante 4 do STF deixou o tema em aberto."
          >
            <Select id="insalubridadeBase" name="insalubridadeBase" defaultValue={valores.insalubridadeBase} disabled={!canEdit}>
              {BASE_INSALUBRIDADE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </Select>
          </CampoForm>
        </FieldGrid>

        <div className="space-y-2">
          <Checkbox
            name="periculosidadeAplica"
            value="true"
            defaultChecked={valores.periculosidadeAplica}
            disabled={!canEdit}
            label="Aplica periculosidade (30% sobre o salário base)"
          />
          <Checkbox
            name="periculosidadeIntegral"
            value="true"
            defaultChecked={valores.periculosidadeIntegral}
            disabled={!canEdit}
            label="Periculosidade sobre a remuneração integral — somente eletricitários (Súmula 191 TST)"
          />
        </div>
      </BlocoDaRescisao>

      <BlocoDaRescisao
        titulo="Médias de variáveis"
        dica="A janela e o período de onde sai a média das verbas variáveis nas férias e no 13º."
      >
        <FieldGrid columns="sm:grid-cols-3">
          <CampoForm label="Janela" htmlFor="mediaMeses" helper={heranca("mediaMeses")} dica="Entre 3 e 12.">
            <CampoNumero
              id="mediaMeses"
              name="mediaMeses"
              min={3}
              max={12}
              suffix="meses"
              defaultValue={valores.mediaMeses}
              disabled={!canEdit}
            />
          </CampoForm>

          <CampoForm label="Base das férias" htmlFor="mediaBaseFerias" helper={heranca("mediaBaseFerias")}>
            <Select id="mediaBaseFerias" name="mediaBaseFerias" defaultValue={valores.mediaBaseFerias} disabled={!canEdit}>
              {MEDIA_BASE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </Select>
          </CampoForm>

          <CampoForm label="Base do 13º" htmlFor="mediaBaseDecimoTerceiro" helper={heranca("mediaBaseDecimoTerceiro")}>
            <Select
              id="mediaBaseDecimoTerceiro"
              name="mediaBaseDecimoTerceiro"
              defaultValue={valores.mediaBaseDecimoTerceiro}
              disabled={!canEdit}
            >
              {MEDIA_BASE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </Select>
          </CampoForm>
        </FieldGrid>
      </BlocoDaRescisao>

      <BlocoDaRescisao
        titulo="Conferência"
        dica="Quanto de diferença o cálculo aceita antes de acusar divergência no TRCT, e como o 1/3 vem."
      >
        {/* Um campo só, de percentual: na coluna de um terço, a mesma das
            médias acima — era meia tela para um número de até 5. */}
        <FieldGrid columns="sm:grid-cols-3">
          <CampoForm
            label="Tolerância de divergência"
            htmlFor="toleranciaPct"
            helper={heranca("toleranciaPct")}
            dica="Máximo 5% — acima disso divergências reais deixariam de acender."
          >
            <Input
              id="toleranciaPct"
              name="toleranciaPct"
              type="number"
              step="0.1"
              min={0}
              max={5}
              suffix="%"
              defaultValue={valores.toleranciaPct}
              disabled={!canEdit}
            />
          </CampoForm>
        </FieldGrid>

        <div>
          <Checkbox
            name="tercoApresentadoSeparado"
            value="true"
            defaultChecked={valores.tercoApresentadoSeparado}
            disabled={!canEdit}
            label="A contabilidade apresenta o 1/3 constitucional como item separado"
          />
        </div>
      </BlocoDaRescisao>

      <BlocoDaRescisao
        titulo="Verbas não praticadas"
        dica="Marcadas aqui deixam de entrar no total — mas continuam aparecendo na conferência com o valor que teriam, pra ninguém esconder verba devida sem querer."
      >
        {/* A chave remonta o bloco quando o que está gravado muda (depois de
            salvar), para a marcação partir do valor novo. */}
        <VerbasNaoPraticadas
          key={valores.verbasDesabilitadas.join(",")}
          iniciais={valores.verbasDesabilitadas}
          canEdit={canEdit}
        />
      </BlocoDaRescisao>

      <BlocoDaRescisao
        titulo="Convenção coletiva"
        dica="Texto de orientação exibido ao conferente — não é regra executável. O motor não interpreta cláusula de CCT."
      >
        <CampoForm label="Sindicato / CCT" htmlFor="cctNome" helper={heranca("cctNome")}>
          <Input id="cctNome" name="cctNome" type="text" defaultValue={valores.cctNome ?? ""} maxLength={180} disabled={!canEdit} />
        </CampoForm>
        <CampoForm label="Observações da CCT" htmlFor="cctObservacoes" helper={heranca("cctObservacoes")}>
          <Textarea
            id="cctObservacoes"
            name="cctObservacoes"
            rows={3}
            defaultValue={valores.cctObservacoes ?? ""}
            disabled={!canEdit}
            placeholder="Ex: piso da categoria, adicionais previstos, prazos específicos…"
          />
        </CampoForm>
      </BlocoDaRescisao>

      {canEdit && <FormFooter pending={isPending} submitLabel="Salvar configuração" />}
    </form>
  );
}

/**
 * Um bloco da configuração (MEL-944, 02/12/2026): o cartão com o título dentro
 * e o que o bloco faz no "?" — no lugar do parágrafo ao lado.
 */
function BlocoDaRescisao({ titulo, dica, children }: { titulo: string; dica: string; children: React.ReactNode }) {
  return (
    <Card as="section" className="p-5 flex flex-col gap-4">
      <div className="flex items-center gap-1.5">
        <h2 className="text-card-title font-semibold text-fg">{titulo}</h2>
        <AjudaDoCampo texto={dica} rotulo={titulo} />
      </div>
      {children}
    </Card>
  );
}

const GRUPOS_DE_VERBAS = gruposDeVerbas();
const PALAVRA = { um: "marcada", varios: "marcadas" };

/**
 * As verbas que a empresa não pratica, por grupo da conferência (escolha A da
 * página "Telas pesadas", 08/10/2026): cada grupo num `BlocoRecolhivel` que
 * começa fechado, com "2 de 8 marcadas" na linha e "Marcar o grupo" ao lado.
 * Eram as quinze caixas abertas numa lista só. Prazos e documentos não entra:
 * não tem verba de valor para tirar do total.
 *
 * As caixas são controladas e sem `name`; o que vai para o formulário são os
 * campos escondidos, um por verba marcada — o mesmo `verbasDesabilitadas` de
 * antes. Assim "Marcar o grupo" vale com o bloco fechado. Quando o React limpa
 * o formulário depois de enviar, a marcação volta ao que está gravado, como
 * faria a caixa não controlada (a mesma regra do `Switch`).
 */
function VerbasNaoPraticadas({ iniciais, canEdit }: { iniciais: string[]; canEdit: boolean }) {
  const [marcadas, setMarcadas] = useState(() => new Set(iniciais));
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const form = raiz.current?.closest("form");
    if (!form) return;
    const voltar = () => setMarcadas(new Set(iniciais));
    form.addEventListener("reset", voltar);
    return () => form.removeEventListener("reset", voltar);
  }, [iniciais]);

  const marcar = (chaves: string[], ligar: boolean) => setMarcadas((atual) => marcarGrupo(atual, chaves, ligar));

  return (
    <div ref={raiz} className="flex flex-col gap-2">
      {[...marcadas].map((chave) => (
        <input key={chave} type="hidden" name="verbasDesabilitadas" value={chave} />
      ))}
      {GRUPOS_DE_VERBAS.map((g) => {
        const chaves = g.itens.map((i) => i.key);
        const n = quantosNoConjunto(marcadas, chaves);
        const todas = n === chaves.length;
        return (
          <BlocoRecolhivel
            key={g.chave}
            titulo={g.rotulo}
            resumo={contagemDoBloco(n, chaves.length, PALAVRA)}
            espacoDaAcao="pr-36"
            acao={
              canEdit && (
                <Button
                  variant="link"
                  className="text-ui leading-5"
                  onClick={() => marcar(chaves, !todas)}
                  aria-label={`${todas ? "Desmarcar" : "Marcar"} o grupo ${g.rotulo}`}
                >
                  {todas ? "Desmarcar o grupo" : "Marcar o grupo"}
                </Button>
              )
            }
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 pt-1">
              {g.itens.map((i) => (
                <Checkbox
                  key={i.key}
                  checked={marcadas.has(i.key)}
                  onChange={(e) => marcar([i.key], e.target.checked)}
                  disabled={!canEdit}
                  label={i.label}
                />
              ))}
            </div>
          </BlocoRecolhivel>
        );
      })}
    </div>
  );
}
