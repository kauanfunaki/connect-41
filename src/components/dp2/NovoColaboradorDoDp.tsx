"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { CampoForm } from "@/components/ui/CampoForm";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";

/**
 * O "+ Novo colaborador" do DP (09/12/2026, MEL-1280, escolha K3 = C da página
 * de opções do DP): a admissão começa na ficha — Pessoas › Nova pessoa, com o
 * assistente e o link de admissão digital — e o DP só completa o contrato. A
 * janela dá os dois caminhos: cadastrar a pessoa nova, ou completar o contrato
 * de quem já está cadastrado na empresa sem contrato (escolhido digitando).
 * A janela antiga de cadastrar pessoa e contrato de uma vez saiu da tela; a
 * ação (`criarColaboradorDp2Action`) continua no servidor.
 */
export function NovoColaboradorDoDp({ hrefDaPessoaNova, semContrato, hrefDoContrato }: { hrefDaPessoaNova: string; semContrato: { id: string; nome: string }[]; hrefDoContrato: string }) {
  const router = useRouter();
  const [aberta, setAberta] = useState(false);
  const [escolhida, setEscolhida] = useState("");
  return (
    <>
      <Button size="sm" onClick={() => setAberta(true)}>
        <Plus size={14} aria-hidden="true" />
        Novo colaborador
      </Button>
      <Modal open={aberta} onClose={() => setAberta(false)} title="Novo colaborador" maxWidth="max-w-lg">
        <div className="flex flex-col gap-5">
          <section className="flex flex-col gap-2">
            <span className="c41-rotulo">Pessoa nova</span>
            <p className="text-body text-fg-secondary">
              A admissão começa na ficha da pessoa: o assistente de cadastro e o link de admissão digital, para ela mesma preencher os dados. Depois, o contrato se completa aqui.
            </p>
            <div>
              <Button href={hrefDaPessoaNova} variant="secondary" size="sm">
                <UserPlus size={14} aria-hidden="true" />
                Cadastrar em Pessoas
              </Button>
            </div>
          </section>
          <section className="flex flex-col gap-2 border-t border-border pt-4">
            <span className="c41-rotulo">Já cadastrada, sem contrato</span>
            {semContrato.length === 0 ? (
              <p className="text-body text-fg-muted">Todos os colaboradores da empresa já têm contrato.</p>
            ) : (
              <div className="flex flex-wrap items-end gap-3">
                <CampoForm label="Colaborador" htmlFor="novo-sem-contrato" className="min-w-64 flex-1">
                  <EscolhaComBusca id="novo-sem-contrato" value={escolhida} onChange={(v) => setEscolhida(v)} placeholder="Digite o nome…" opcoes={semContrato.map((p) => ({ value: p.id, label: p.nome }))} />
                </CampoForm>
                <Button
                  size="sm"
                  disabled={!escolhida}
                  onClick={() => {
                    setAberta(false);
                    router.push(`${hrefDoContrato}${hrefDoContrato.includes("?") ? "&" : "?"}pessoa=${escolhida}`, { scroll: false });
                  }}
                >
                  Completar o contrato
                </Button>
              </div>
            )}
          </section>
        </div>
      </Modal>
    </>
  );
}
