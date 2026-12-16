"use client";

import { useState, useTransition } from "react";
import { Share2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { Selo } from "@/components/ui/Selo";
import { SeletorDeSetores, type OpcaoDeSetor } from "@/components/ui/SeletorDeSetores";
import { useToast } from "@/components/ui/Toast";
import { compartilharNoApoio } from "@/app/(app)/apoio/compartilhar-actions";
import type { TipoDoApoio } from "@/lib/apoio/compartilhamento";

export type AlvoDoCompartilhar = { id: string; titulo: string; compartilhadoCom: string[] };

const O_QUE_VEEM: Record<TipoDoApoio, string> = {
  senha: "Quem trabalha nos setores marcados vê e revela esta senha. Não edita nem exclui, e cada abertura fica registrada.",
  fluxos: "Quem é dos setores marcados lê os fluxos desta pasta e baixa os arquivos. Não edita nem exclui.",
  manual: "Quem é dos setores marcados lê as páginas deste manual. Não edita nem exclui.",
};

/**
 * "Compartilhar com outros setores" (16/12/2026, FUN-1369), a mesma janela nas
 * três abas do Apoio. Só abre para quem coordena o setor dono; a action confere
 * de novo. Desmarcar um setor tira o acesso dele na hora.
 */
export function CompartilharComSetores({ tipo, alvo, setores, aoFechar }: { tipo: TipoDoApoio; alvo: AlvoDoCompartilhar | null; setores: OpcaoDeSetor[]; aoFechar: () => void }) {
  return (
    <Modal open={alvo !== null} onClose={aoFechar} title="Compartilhar com outros setores">
      {alvo && <Formulario key={alvo.id} tipo={tipo} alvo={alvo} setores={setores} aoFechar={aoFechar} />}
    </Modal>
  );
}

function Formulario({ tipo, alvo, setores, aoFechar }: { tipo: TipoDoApoio; alvo: AlvoDoCompartilhar; setores: OpcaoDeSetor[]; aoFechar: () => void }) {
  const [marcados, setMarcados] = useState<string[]>(alvo.compartilhadoCom);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const toast = useToast();

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setErro(null);
        startTransition(async () => {
          const r = await compartilharNoApoio(tipo, alvo.id, marcados);
          if ("error" in r) return setErro(r.error);
          toast.success(marcados.length === 0 ? "Só o setor dono vê agora." : "Compartilhamento salvo.");
          aoFechar();
        });
      }}
    >
      <div className="flex flex-col gap-1">
        <p className="text-body font-medium text-fg">{alvo.titulo}</p>
        <p className="text-helper text-fg-muted">{O_QUE_VEEM[tipo]}</p>
      </div>
      <SeletorDeSetores rotulo="Setores que também veem" opcoes={setores} valor={marcados} onChange={setMarcados} vazio="O escritório não tem outro setor ativo." />
      <FormFooter pending={pendente} submitLabel="Salvar" onCancel={aoFechar} erro={erro} />
    </form>
  );
}

/**
 * O selo do compartilhamento na linha ou na pasta: para quem recebe, de que
 * setor veio; para o setor dono, com quantos outros está.
 */
export function SeloDoCompartilhamento({ de, com }: { de?: string | null; com?: readonly string[] }) {
  if (de) return <Selo dica={`Compartilhado por ${de}: só leitura`}>De {de}</Selo>;
  if (!com || com.length === 0) return null;
  return (
    <Selo dica={`Também veem: ${com.join(", ")}`}>
      <Share2 size={10} aria-hidden className="mr-1 inline-block" />
      {com.length === 1 ? com[0] : `${com.length} setores`}
    </Selo>
  );
}
