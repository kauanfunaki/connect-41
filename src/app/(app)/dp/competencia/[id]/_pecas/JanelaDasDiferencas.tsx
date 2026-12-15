"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { CampoMes } from "@/components/ui/CampoMes";
import { Input } from "@/components/ui/Input";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { Stepper } from "@/components/ui/Stepper";
import { useToastSeHouver } from "@/components/ui/Toast";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import type { AcaoDoDp2, EstadoDoDp2 } from "@/components/dp2/Formulario";

type Tipo = "SALARIO" | "RUBRICA" | "SALARIO_FAMILIA";

const PASSOS = ["O que mudou", "Período e instrumento", "Valores e quem"];

/**
 * As diferenças retroativas em passos (09/12/2026, MEL-1280, escolha EV2):
 * 1. o que mudou, em cartões (Salário · Rubrica · Salário-família); 2. o
 * período e o instrumento; 3. só os valores do tipo escolhido e quem. Eram 11
 * campos à vista, metade valendo só para um dos tipos, e o "tpAcConv" do
 * eSocial na dica. Os campos dos passos escondidos continuam no formulário: a
 * ação recebe os mesmos nomes de antes.
 */
export function JanelaDasDiferencas({
  acao,
  competenciaId,
  instrumentos,
  rubricas,
  pessoas,
  fecharHref,
}: {
  acao: AcaoDoDp2;
  competenciaId: string;
  instrumentos: readonly (readonly [string, string])[];
  rubricas: { codigo: string; nome: string }[];
  pessoas: { id: string; nome: string }[];
  fecharHref: string;
}) {
  const router = useRouter();
  const fechar = () => router.push(fecharHref, { scroll: false });
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>(acao, null);
  const avisos = useToastSeHouver();
  const visto = useRef<EstadoDoDp2>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const [passo, setPasso] = useState(0);
  const [tipo, setTipo] = useState<Tipo>("SALARIO");

  useEffect(() => {
    if (!estado?.ok || visto.current === estado) return;
    visto.current = estado;
    avisos?.success(estado.texto);
    router.push(fecharHref, { scroll: false });
  }, [estado, avisos, fecharHref, router]);

  // Avança só com os campos do passo preenchidos como o navegador pede.
  function avancar() {
    const caixa = formulario.current?.querySelector<HTMLElement>(`[data-passo="${passo}"]`);
    const campos = caixa ? Array.from(caixa.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")) : [];
    if (campos.every((c) => c.type === "hidden" || c.reportValidity())) setPasso((p) => Math.min(p + 1, PASSOS.length - 1));
  }

  const familia = tipo === "SALARIO_FAMILIA";
  return (
    <Modal open onClose={fechar} title="Diferenças retroativas" maxWidth="max-w-2xl">
      <p className="text-helper text-fg-muted -mt-1 mb-3">
        O Connect refaz os meses fechados do período e lança a diferença nesta folha, com o INSS apurado mês a mês.
      </p>
      <div className="mb-4">
        <Stepper
          compacto
          steps={PASSOS.map((label, i) => ({ label, status: i === passo ? "current" : i < passo ? "done" : "upcoming" }))}
          onStepClick={(i) => {
            if (i < passo) setPasso(i);
          }}
        />
      </div>
      <form
        ref={formulario}
        onSubmit={(e) => {
          e.preventDefault();
          if (passo < PASSOS.length - 1) {
            avancar();
            return;
          }
          const dados = new FormData(e.currentTarget);
          startTransition(() => enviar(dados));
        }}
      >
        <input type="hidden" name="competenciaId" value={competenciaId} />

        <div data-passo="0" className={passo !== 0 ? "hidden" : ""}>
          <RadioGroup<Tipo>
            name="tipo"
            legenda="O que mudou"
            valor={tipo}
            onChange={setTipo}
            colunas="sm:grid-cols-3"
            opcoes={[
              { valor: "SALARIO", rotulo: "Salário", descricao: "Reajuste por percentual, piso ou os dois." },
              { valor: "RUBRICA", rotulo: "Rubrica", descricao: "Uma rubrica paga a menor no período." },
              { valor: "SALARIO_FAMILIA", rotulo: "Salário-família", descricao: "A cota que faltou pagar." },
            ]}
          />
        </div>

        <div data-passo="1" className={`${passo !== 1 ? "hidden" : "grid"} gap-4 sm:grid-cols-2`}>
          <CampoForm label="Do mês" htmlFor="dif-de">
            <CampoMes id="dif-de" name="de" required={passo === 1} />
          </CampoForm>
          <CampoForm label="Até o mês" htmlFor="dif-ate">
            <CampoMes id="dif-ate" name="ate" required={passo === 1} />
          </CampoForm>
          {!familia && (
            <>
              <CampoForm
                label="Instrumento"
                htmlFor="dif-instrumento"
                dica="O que autorizou a diferença. Vai no eSocial, no S-1200 deste mês (campo tpAcConv do grupo infoPerAnt)."
              >
                <Select id="dif-instrumento" name="instrumento" defaultValue="C">
                  {instrumentos.map(([k, nome]) => (
                    <option key={k} value={k}>
                      {nome}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Data de assinatura" htmlFor="dif-data" dica="Obrigatória para convenção, acordo, dissídio e legislação.">
                <CampoData id="dif-data" name="dataInstrumento" />
              </CampoForm>
            </>
          )}
          <CampoForm label="Descrição" htmlFor="dif-descricao" className="sm:col-span-2">
            <Input id="dif-descricao" name="descricao" maxLength={255} placeholder={familia ? "Salário-família retroativo" : "Convenção 2027/2028, cláusula 3ª"} />
          </CampoForm>
        </div>

        <div data-passo="2" className={`${passo !== 2 ? "hidden" : "grid"} gap-4 sm:grid-cols-2`}>
          {tipo === "SALARIO" && (
            <>
              <CampoForm label="Percentual de reajuste" htmlFor="dif-percentual">
                <CampoComMascara id="dif-percentual" name="percentual" mascara="percentual" maxDigitos={3} placeholder="5,00" />
              </CampoForm>
              <CampoForm label="Piso" htmlFor="dif-piso" dica="Quem ganhava abaixo do piso sobe para ele.">
                <CampoComMascara id="dif-piso" name="piso" mascara="dinheiro" placeholder="1.800,00" />
              </CampoForm>
            </>
          )}
          {tipo === "RUBRICA" && (
            <>
              <CampoForm label="Rubrica paga a menor" htmlFor="dif-rubrica">
                <EscolhaComBusca
                  id="dif-rubrica"
                  name="rubrica"
                  required={passo === 2}
                  mensagemObrigatoria="Escolha a rubrica que foi paga a menor."
                  opcoes={rubricas.map((r) => ({ value: r.codigo, label: r.nome, descricao: r.codigo, busca: r.codigo }))}
                />
              </CampoForm>
              <CampoForm label="Quanto faltou" htmlFor="dif-percentual" dica="Percentual sobre o valor pago.">
                <CampoComMascara id="dif-percentual" name="percentual" mascara="percentual" maxDigitos={3} placeholder="5,00" />
              </CampoForm>
            </>
          )}
          {familia && (
            <CampoForm label="Filhos com direito no período" htmlFor="dif-filhos">
              <CampoComMascara id="dif-filhos" name="filhos" mascara="inteiro" maxDigitos={2} required={passo === 2} />
            </CampoForm>
          )}
          <CampoForm label="Colaborador" htmlFor="dif-pessoa" className="sm:col-span-2">
            <EscolhaComBusca
              id="dif-pessoa"
              name="personId"
              vazioLabel="Todos com cálculo no período"
              placeholder="Todos com cálculo no período"
              opcoes={pessoas.map((p) => ({ value: p.id, label: p.nome }))}
            />
          </CampoForm>
        </div>

        <FormFooter
          fixo="modal"
          pending={enviando}
          submitLabel={passo < PASSOS.length - 1 ? "Continuar" : "Calcular e lançar"}
          pendingLabel="Calculando…"
          onCancel={fechar}
          esquerda={
            passo > 0 ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setPasso((p) => p - 1)} disabled={enviando}>
                Voltar
              </Button>
            ) : undefined
          }
          erro={estado && !estado.ok ? estado.texto : undefined}
        />
      </form>
    </Modal>
  );
}
