"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, UserCheck, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { CampoForm } from "@/components/ui/CampoForm";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";

type Caminho = "nova" | "existente";

/**
 * O "+ Novo colaborador" do DP (09/12/2026, MEL-1280, escolha K3 = C da página
 * de opções do DP): a admissão começa na ficha — Pessoas › Nova pessoa, com o
 * assistente e o link de admissão digital — e o DP só completa o contrato. A
 * janela dá os dois caminhos: cadastrar a pessoa nova, ou completar o contrato
 * de quem já está cadastrado na empresa sem contrato (escolhido digitando).
 * A janela antiga de cadastrar pessoa e contrato de uma vez saiu da tela; a
 * ação (`criarColaboradorDp2Action`) continua no servidor.
 */
export function NovoColaboradorDoDp({
  hrefDaPessoaNova,
  semContrato,
  hrefDoContrato,
}: {
  /** `null` para quem não cadastra pessoa (o Colaborador do setor): o endereço responderia "não encontrada" (BUG-1401). */
  hrefDaPessoaNova: string | null;
  semContrato: { id: string; nome: string }[];
  hrefDoContrato: string;
}) {
  const router = useRouter();
  const [aberta, setAberta] = useState(false);
  const [caminho, setCaminho] = useState<Caminho>(hrefDaPessoaNova ? "nova" : "existente");
  const [escolhida, setEscolhida] = useState("");
  const temSemContrato = semContrato.length > 0;
  const fechar = () => setAberta(false);
  // Sem cadastrar pessoa nem contrato a completar, a janela não teria o que fazer.
  if (!hrefDaPessoaNova && !temSemContrato) return null;
  const seguir = () => {
    fechar();
    if (caminho === "nova") {
      if (hrefDaPessoaNova) router.push(hrefDaPessoaNova);
    } else router.push(`${hrefDoContrato}${hrefDoContrato.includes("?") ? "&" : "?"}pessoa=${escolhida}`, { scroll: false });
  };
  return (
    <>
      <Button size="sm" onClick={() => setAberta(true)}>
        <Plus size={14} aria-hidden="true" />
        Novo colaborador
      </Button>
      {/* MEL-1349 (15/12/2026): no padrão das janelas de cadastro de mais de um
          caminho (DESIGN-SYSTEM-FORMULARIOS, "Cadastro de mais de um tipo"):
          o caminho em cartões no topo, o que ele pede embaixo e o rodapé
          padrão, com o botão que diz o que faz. Eram dois rótulos soltos, cada
          um com o seu botão pequeno. */}
      <Modal open={aberta} onClose={fechar} title="Novo colaborador" maxWidth="max-w-xl">
        <div className="flex flex-col gap-5">
          <RadioGroup<Caminho>
            legenda="Quem entra"
            variante="cartao"
            colunas="sm:grid-cols-2"
            valor={caminho}
            onChange={setCaminho}
            opcoes={[
              {
                valor: "nova",
                rotulo: "Pessoa nova",
                descricao: hrefDaPessoaNova ? "Cadastro e admissão digital em Pessoas" : "Quem cadastra é o gestor do setor ou o administrador",
                icone: <UserPlus size={16} aria-hidden="true" />,
                disabled: !hrefDaPessoaNova,
              },
              {
                valor: "existente",
                rotulo: "Já cadastrada, sem contrato",
                descricao: temSemContrato ? `${semContrato.length} ${semContrato.length === 1 ? "pessoa" : "pessoas"} na empresa` : "Todos da empresa já têm contrato",
                icone: <UserCheck size={16} aria-hidden="true" />,
                disabled: !temSemContrato,
              },
            ]}
          />
          {caminho === "nova" ? (
            <p className="text-body text-fg-secondary">
              A admissão começa na ficha da pessoa: o assistente de cadastro e o link de admissão digital, para ela mesma preencher os dados. Depois, o contrato se completa aqui.
            </p>
          ) : (
            <CampoForm label="Colaborador" htmlFor="novo-sem-contrato" required>
              <EscolhaComBusca id="novo-sem-contrato" value={escolhida} onChange={(v) => setEscolhida(v)} placeholder="Digite o nome…" opcoes={semContrato.map((p) => ({ value: p.id, label: p.nome }))} />
            </CampoForm>
          )}
          <FormFooter
            pending={false}
            onCancel={fechar}
            onSubmit={seguir}
            submitLabel={caminho === "nova" ? "Cadastrar em Pessoas" : "Completar o contrato"}
            submitDisabled={caminho === "existente" && !escolhida}
          />
        </div>
      </Modal>
    </>
  );
}
