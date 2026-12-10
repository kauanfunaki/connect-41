"use client";

import { useState, useTransition } from "react";
import { ModalDoDp2 } from "@/components/dp2/ModalDoDp2";
import type { AcaoDoDp2 } from "@/components/dp2/Formulario";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { CampoData } from "@/components/ui/CampoData";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { EscolhaComBusca, type BuscaDaEscolha } from "@/components/shared/EscolhaComBusca";
import { PERCENTUAL_PADRAO } from "@/lib/dp/filaDeHorasExtras";
import { useToast } from "@/components/ui/Toast";
import { TIPO_DO_DIA } from "./rotulosDoDP";

/**
 * Lançar horas extras numa janela com o rodapé padrão (09/12/2026, MEL-1280,
 * escolhas H1, H2 e X10): Colaborador · Data · Tipo de dia · Horas extras ·
 * Justificativa. Era o formulário sempre aberto embaixo da lista da ficha, com
 * Horas devidas, Horas trabalhadas e Adicional (%) — que a folha não usava: o
 * percentual vem da convenção, e a janela diz qual é.
 *
 * Na fila (DP › Horas extras) o colaborador é escolhido digitando o nome
 * (X14); na ficha ele já vem escolhido. A janela abre pela URL (`?lancar=1`)
 * e fecha voltando a `fecharHref`.
 */
export function JanelaDeHoraExtra({
  acao,
  fecharHref,
  pessoa,
  percentual,
  buscar,
  percentualDaPessoa,
}: {
  acao: AcaoDoDp2;
  fecharHref: string;
  /** Na ficha: a pessoa da ficha, sem escolha. */
  pessoa?: { id: string; nome: string };
  /** O texto do percentual da pessoa da ficha (ou o padrão, na fila). */
  percentual?: string;
  /** Na fila: a busca do colaborador no servidor. */
  buscar?: BuscaDaEscolha;
  /** Na fila: o percentual da convenção do colaborador escolhido. */
  percentualDaPessoa?: (personId: string) => Promise<string>;
}) {
  const toast = useToast();
  // O resultado no aviso rápido: a janela fecha sozinha ao gravar (X11).
  const lancar: AcaoDoDp2 = async (anterior, dados) => {
    const r = await acao(anterior, dados);
    if (r?.ok) toast.success(r.texto);
    return r;
  };
  const [texto, setTexto] = useState(percentual ?? PERCENTUAL_PADRAO);
  const [, carregar] = useTransition();
  const escolher = (personId: string) => {
    if (!percentualDaPessoa) return;
    if (!personId) return setTexto(PERCENTUAL_PADRAO);
    carregar(async () => setTexto(await percentualDaPessoa(personId)));
  };

  return (
    <ModalDoDp2 titulo="Lançar horas extras" acao={lancar} rotulo="Lançar horas extras" fecharHref={fecharHref}>
      <div className="space-y-4">
        {pessoa ? (
          <>
            <input type="hidden" name="personId" value={pessoa.id} />
            <CampoForm label="Colaborador" htmlFor="he-pessoa">
              <p id="he-pessoa" className="text-body text-fg">
                {pessoa.nome}
              </p>
            </CampoForm>
          </>
        ) : (
          <CampoForm label="Colaborador" htmlFor="he-pessoa" required>
            <EscolhaComBusca
              id="he-pessoa"
              name="personId"
              opcoes={[]}
              buscar={buscar}
              required
              mensagemObrigatoria="Escolha o colaborador."
              placeholder="Digite o nome…"
              onChange={(valor) => escolher(valor)}
            />
          </CampoForm>
        )}
        <FieldGrid columns="sm:grid-cols-3">
          <CampoForm label="Data" htmlFor="he-data" required>
            <CampoData id="he-data" name="date" required />
          </CampoForm>
          <CampoForm label="Tipo de dia" htmlFor="he-dia">
            <Select id="he-dia" name="dayType" defaultValue="UTIL">
              {Object.entries(TIPO_DO_DIA).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Horas extras" htmlFor="he-horas" required>
            <Input id="he-horas" name="overtimeHours" inputMode="decimal" placeholder="2,5" suffix="h" required />
          </CampoForm>
        </FieldGrid>
        <p className="text-helper text-fg-muted" aria-live="polite">
          {texto}
        </p>
        <CampoForm label="Justificativa" htmlFor="he-justificativa">
          <Textarea id="he-justificativa" name="justification" rows={2} maxLength={2000} />
        </CampoForm>
      </div>
    </ModalDoDp2>
  );
}
