"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CampoData } from "@/components/ui/CampoData";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoDeEmpresa } from "@/components/shared/CampoDeEmpresa";
import { opcoesDeEmpresa, type EmpresaParaEscolher } from "@/lib/empresas/opcoesDoSeletor";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Modal } from "@/components/ui/Modal";
import { criarPendencia } from "@/app/(app)/pendencias/actions";
import { CampoGuardarNosArquivos } from "@/components/arquivos/CampoGuardarNosArquivos";
import { ROTULO_DO_TIPO, TIPOS_DA_PENDENCIA, LIMITE_DO_TITULO } from "@/lib/financeiro/pendencias/regras";
import { CampoDeAnexos } from "./CampoDeAnexos";
import { FormFooter } from "@/components/ui/FormFooter";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

export type LancamentoVinculado = { id: string; companyId: string; rotulo: string };

/**
 * Abrir pendência num modal.
 *
 * Chega aberto quando a tela veio de um lançamento (`/pagar` → "Abrir
 * pendência"): empresa travada na do lançamento e o vínculo já preenchido —
 * trocar a empresa ali faria a action recusar o vínculo de qualquer jeito.
 */
export function NovaPendencia({
  empresas,
  empresaPadrao,
  lancamento,
  abertoDeInicio = false,
  setores,
  setorPadrao,
}: {
  empresas: EmpresaParaEscolher[];
  empresaPadrao?: string;
  lancamento?: LancamentoVinculado | null;
  abertoDeInicio?: boolean;
  /**
   * Os setores em nome dos quais a pessoa pode pedir (01/10: qualquer setor pede
   * ao cliente). Sem a lista é a tela do BPO, que pede pelo setor do módulo.
   */
  setores?: { code: string; label: string }[];
  /** O setor que já vem escolhido: o de origem do Administrador e do Super Admin (Ajustes Gerais 6D, 02/12/2026). */
  setorPadrao?: string | null;
}) {
  const deOutrosSetores = !!setores && setores.length > 0;
  const router = useRouter();
  const [aberto, setAberto] = useState(abertoDeInicio);
  const [erro, setErro] = useState<string | null>(null);
  const [criada, setCriada] = useState<{ endereco: string; aviso: string } | null>(null);
  // A empresa escolhida, para o "Guardar também em Arquivos" buscar as pastas dela.
  const [empresaId, setEmpresaId] = useState<string | null>(lancamento?.companyId ?? empresaPadrao ?? null);
  const [pendente, startTransition] = useTransition();

  function fechar() {
    setAberto(false);
    setErro(null);
    setCriada(null);
  }

  return (
    <>
      {/* No cabeçalho da tela, no tamanho dos outros botões de criar (5A, 08/10/2026). */}
      <Button onClick={() => setAberto(true)}>
        <Plus size={14} /> {deOutrosSetores ? "Novo pedido ao cliente" : "Nova pendência"}
      </Button>
      <Modal open={aberto} onClose={fechar} title={deOutrosSetores ? "Novo pedido ao cliente" : "Nova pendência ao cliente"} maxWidth="max-w-xl">
        {criada ? (
          // Com aviso (e-mail que não saiu), a pessoa precisa ler antes de ir
          // para a pendência — navegar direto engoliria a mensagem.
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <p className="text-ui">Pendência aberta.</p>
              <p className="text-helper text-warning-fg">{criada.aviso}</p>
            </div>
            <RodapeDaJanela>
              <Button variant="secondary" onClick={fechar}>
                Fechar
              </Button>
              <Button href={criada.endereco}>Abrir pendência</Button>
            </RodapeDaJanela>
          </div>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const dados = new FormData(e.currentTarget);
              setErro(null);
              startTransition(async () => {
                const r = await criarPendencia(dados);
                if ("error" in r) setErro(r.error);
                else if (r.aviso) setCriada({ endereco: r.endereco, aviso: r.aviso });
                else router.push(r.endereco);
              });
            }}
          >
            {setores && setores.length === 1 && <input type="hidden" name="sectorCode" value={setores[0]!.code} />}
            {setores && setores.length > 1 && (
              <CampoForm label="Setor que pede" htmlFor="pendencia-setor" required dica="O cliente vê de qual setor veio o pedido.">
                <Select id="pendencia-setor" name="sectorCode" defaultValue={setorPadrao && setores.some((s) => s.code === setorPadrao) ? setorPadrao : ""} required>
                  <option value="" disabled>
                    Escolha o setor
                  </option>
                  {setores.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </CampoForm>
            )}

            {lancamento ? (
              <>
                <input type="hidden" name="companyId" value={lancamento.companyId} />
                <input type="hidden" name="financeEntryId" value={lancamento.id} />
                {/* Revisão de 05/10: botão não é link — o "sem vínculo" era texto azul. */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-md border border-border bg-surface-2 px-3 py-2 text-fs-2">
                  <span>
                    <span className="text-fg-muted">Vinculada ao lançamento </span>
                    <span className="font-medium">{lancamento.rotulo}</span>
                  </span>
                  <Button href="/pendencias?nova=1" variant="ghost" size="xs">
                    <X size={13} />
                    Remover vínculo
                  </Button>
                </div>
              </>
            ) : (
              <CampoForm label="Empresa" htmlFor="pendencia-empresa" required>
                {/* Digitando, com as filiais (escolha 19.4, 08/12/2026): era um <select> com as ~400 empresas. */}
                <CampoDeEmpresa
                  id="pendencia-empresa"
                  name="companyId"
                  opcoes={opcoesDeEmpresa(empresas)}
                  defaultValue={empresaPadrao ?? ""}
                  required
                  onChange={(v) => setEmpresaId(v || null)}
                />
              </CampoForm>
            )}

            <FieldGrid columns="sm:grid-cols-[minmax(0,1fr)_180px]">
              <CampoForm label="Tipo" htmlFor="pendencia-tipo" required>
                <Select id="pendencia-tipo" name="kind" defaultValue="DOCUMENTO">
                  {TIPOS_DA_PENDENCIA.map((t) => (
                    <option key={t} value={t}>
                      {ROTULO_DO_TIPO[t]}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Prazo" htmlFor="pendencia-prazo">
                <CampoData id="pendencia-prazo" name="dueDate" />
              </CampoForm>
            </FieldGrid>

            <CampoForm
              label="Título"
              htmlFor="pendencia-titulo"
              required
              dica="É o que vai no e-mail ao cliente — sem valor nem dado sensível."
            >
              <Input id="pendencia-titulo" name="title" maxLength={LIMITE_DO_TITULO} required placeholder="Comprovante do aluguel de agosto" />
            </CampoForm>

            <CampoForm label="Descrição" htmlFor="pendencia-descricao" dica="Visível só dentro do portal.">
              <Textarea id="pendencia-descricao" name="description" rows={4} maxLength={5000} />
            </CampoForm>

            <CampoForm label="Anexos" htmlFor="pendencia-anexo-0">
              <CampoDeAnexos idBase="pendencia-anexo" />
            </CampoForm>
            <CampoGuardarNosArquivos companyId={empresaId} id="pendencia-guardar-em-pasta" />

            <FormFooter
              pending={pendente}
              pendingLabel="Abrindo…"
              submitLabel="Abrir pendência"
              onCancel={fechar}
              erro={erro}
            />
          </form>
        )}
      </Modal>
    </>
  );
}
