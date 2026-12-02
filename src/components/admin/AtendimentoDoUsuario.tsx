"use client";

import { useId, useState, useTransition } from "react";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";

type Opcao = { id: string; nome: string };
type Vincular = (alvo: string, conta: string | null) => Promise<{ error: string } | void>;

/**
 * Quem a conta é na equipe, no fim do painel do usuário (escolha 3A dos
 * Ajustes de 15/10, 20/10/2026). Era a tela Atendentes e vínculos. O seletor
 * "Atendente do Chatwoot" saiu em 02/12/2026 (MIG-967): a avaliação dos
 * atendentes passou a ler o Atendimento próprio, que já sabe a conta de quem
 * escreveu.
 *
 * Grava na hora e solta o vínculo anterior antes de ligar o novo: uma pessoa
 * nunca fica com duas contas.
 */
export function AtendimentoDoUsuario({
  userId,
  pessoas,
  pessoaAtual,
  vincularPessoa,
}: {
  userId: string;
  /** Colaboradores internos sem conta, mais o desta conta. */
  pessoas: Opcao[];
  pessoaAtual: string | null;
  vincularPessoa: Vincular;
}) {
  const id = useId();
  const [pessoa, setPessoa] = useState(pessoaAtual ?? "");
  const [pendente, startTransition] = useTransition();
  const toast = useToast();

  // Com retorno (auditoria de UX, 30/10/2026): a troca gravava sem aviso nenhum,
  // e uma falha deixava o seletor mostrando um vínculo que não existia.
  function trocar(atual: string, nova: string) {
    setPessoa(nova);
    startTransition(async () => {
      try {
        const soltou = atual && atual !== nova ? await vincularPessoa(atual, null) : undefined;
        if (soltou && "error" in soltou) throw new Error(soltou.error);
        const ligou = nova ? await vincularPessoa(nova, userId) : undefined;
        if (ligou && "error" in ligou) throw new Error(ligou.error);
        toast.success(nova ? "Vínculo salvo." : "Vínculo desfeito.");
      } catch (e) {
        setPessoa(atual);
        toast.error(e instanceof Error && e.message ? e.message : "Não foi possível salvar o vínculo. Tente de novo.");
      }
    });
  }

  if (pessoas.length === 0) return null;

  return (
    <section aria-labelledby={`${id}-titulo`} className="mt-6 space-y-4 border-t border-border pt-5">
      <div>
        <h3 id={`${id}-titulo`} className="text-card-title font-semibold text-fg">
          Atendimento
        </h3>
        <p className="mt-0.5 text-fs-2 text-fg-muted">
          Grava na hora, à parte do Salvar acima — o Cancelar não desfaz esta parte.
        </p>
      </div>
      <CampoForm label="Colaborador interno" htmlFor={`${id}-pessoa`}>
        <Select id={`${id}-pessoa`} value={pessoa} disabled={pendente} onChange={(e) => trocar(pessoa, e.target.value)}>
          <option value="">Nenhum</option>
          {pessoas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </Select>
      </CampoForm>
    </section>
  );
}
