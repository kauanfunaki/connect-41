"use client";

import { useActionState, useMemo, useState } from "react";
import type { TrainingParticipantState } from "@/app/(app)/treinamentos/[id]/turmas/[classId]/actions";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { FormFooter } from "@/components/ui/FormFooter";
import { JanelaDeCadastro } from "@/components/shared/JanelaDeCadastro";
import { EscolhaMultipla } from "@/components/shared/EscolhaMultipla";

export type CandidatoDaTurma = { id: string; nome: string; companyId: string | null; empresa: string | null };

type Acao = (prev: TrainingParticipantState, form: FormData) => Promise<TrainingParticipantState>;

const TODAS = "";

/**
 * "+ Adicionar participantes" na linha de título da lista de participantes
 * (09/12/2026, MEL-1280, D-TRE-3): a janela com a escolha de várias pessoas
 * com busca, a empresa ao lado do nome e o filtro de empresa no topo, que
 * começa pela empresa em foco (X13). Era um seletor simples, uma pessoa por
 * vez, com os colaboradores de todas as empresas e sem dizer de qual eram.
 */
export function AdicionarParticipantes({ action, candidatos, empresaInicial }: { action: Acao; candidatos: CandidatoDaTurma[]; empresaInicial: string | null }) {
  return (
    <JanelaDeEscolherPessoas
      rotulo="Adicionar participantes"
      action={action}
      candidatos={candidatos}
      empresaInicial={empresaInicial}
      vazio="Todos os colaboradores no quadro já estão na turma."
      botao={(n) => (n > 1 ? `Adicionar ${n} participantes` : "Adicionar participante")}
    />
  );
}

/**
 * A janela de escolher várias pessoas, com a empresa no topo (a turma do
 * treinamento e o ciclo de avaliação, 09/12/2026). Envia um `personId` por
 * pessoa escolhida; fecha quando a action volta sem erro.
 */
export function JanelaDeEscolherPessoas({
  rotulo,
  action,
  candidatos,
  empresaInicial,
  vazio,
  botao,
}: {
  rotulo: string;
  action: Acao;
  candidatos: CandidatoDaTurma[];
  empresaInicial: string | null;
  vazio: string;
  botao: (escolhidos: number) => string;
}) {
  return (
    <JanelaDeCadastro rotulo={rotulo} maxWidth="max-w-xl" botao={{ variant: "secondary", size: "sm" }}>
      {(fechar) => <FormularioDasPessoas action={action} candidatos={candidatos} empresaInicial={empresaInicial} fechar={fechar} vazio={vazio} botao={botao} />}
    </JanelaDeCadastro>
  );
}

function FormularioDasPessoas({
  action,
  candidatos,
  empresaInicial,
  fechar,
  vazio,
  botao,
}: {
  action: Acao;
  candidatos: CandidatoDaTurma[];
  empresaInicial: string | null;
  fechar: () => void;
  vazio: string;
  botao: (escolhidos: number) => string;
}) {
  const empresas = useMemo(() => {
    const vistas = new Map<string, string>();
    for (const c of candidatos) if (c.companyId && !vistas.has(c.companyId)) vistas.set(c.companyId, c.empresa ?? "Empresa");
    return [...vistas].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  }, [candidatos]);
  const [empresa, setEmpresa] = useState(empresaInicial && empresas.some(([id]) => id === empresaInicial) ? empresaInicial : TODAS);
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const opcoes = useMemo(
    () =>
      candidatos
        // As já escolhidas ficam na lista ao trocar de empresa, para não sumirem do campo.
        .filter((c) => empresa === TODAS || c.companyId === empresa || escolhidos.includes(c.id))
        .map((c) => ({ value: c.id, label: c.empresa ? `${c.nome} · ${c.empresa}` : c.nome })),
    [candidatos, empresa, escolhidos]
  );

  const [estado, enviar, enviando] = useActionState(async (anterior: TrainingParticipantState, dados: FormData) => {
    const r = await action(anterior, dados);
    if (!r) fechar();
    return r;
  }, null);

  return (
    <form action={enviar} className="space-y-4">
      <CampoForm label="Empresa" htmlFor="participantes-empresa">
        <Select id="participantes-empresa" value={empresa} onChange={(e) => setEmpresa(e.target.value)}>
          <option value={TODAS}>Todas as empresas</option>
          {empresas.map(([id, nome]) => (
            <option key={id} value={id}>
              {nome}
            </option>
          ))}
        </Select>
      </CampoForm>
      <CampoForm label="Colaboradores" htmlFor="participantes-pessoas" required helper={candidatos.length === 0 ? vazio : undefined}>
        <EscolhaMultipla id="participantes-pessoas" opcoes={opcoes} valores={escolhidos} onChange={setEscolhidos} placeholder="Buscar pelo nome…" />
      </CampoForm>
      {escolhidos.map((id) => (
        <input key={id} type="hidden" name="personId" value={id} />
      ))}
      <FormFooter
        pending={enviando}
        pendingLabel="Adicionando…"
        submitLabel={botao(escolhidos.length)}
        submitDisabled={escolhidos.length === 0}
        onCancel={fechar}
        erro={estado?.error}
      />
    </form>
  );
}
