"use client";

import { useState, useTransition } from "react";
import { ChevronRight, Folder, Plus, Undo2 } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { FormFooter } from "@/components/ui/FormFooter";
import { Modal } from "@/components/ui/Modal";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { Selo } from "@/components/ui/Selo";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { CampoDeEmpresa } from "@/components/shared/CampoDeEmpresa";
import type { Opcao } from "@/components/shared/SearchableSelect";
import type { NivelDePastas } from "@/lib/drive/regrasDaPasta/listaServidor";
import { abrirPastasParaRegra } from "@/app/(app)/arquivos/regrasActions";
import { RegrasDaPasta } from "./RegrasDaPasta";

type Lugar = "empresa" | "escritorio";

/**
 * "Nova regra" da tela "Regras das pastas" (17/12/2026, FUN-1420): primeiro de
 * quem é a pasta, depois a pasta, andando um nível por vez — o escritório tem
 * dezenas de milhares, e nenhuma lista única serve. Escolhida, abre a mesma
 * janela do "⋯" da pasta. A pasta que já tem regra abre a dela.
 */
export function NovaRegraDePasta({ empresas }: { empresas: Opcao[] }) {
  const [aberta, setAberta] = useState(false);
  const [lugar, setLugar] = useState<Lugar>("empresa");
  const [empresaId, setEmpresaId] = useState("");
  const [nivel, setNivel] = useState<NivelDePastas | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pasta, setPasta] = useState<string | null>(null);
  const [carregando, startCarregar] = useTransition();

  function limpar() {
    setNivel(null);
    setErro(null);
  }

  function ir(companyId: string | null, pastaId: string | null) {
    setErro(null);
    startCarregar(async () => {
      const r = await abrirPastasParaRegra(companyId, pastaId);
      if ("error" in r) setErro(r.error);
      else setNivel(r);
    });
  }

  function escolherLugar(novo: Lugar) {
    setLugar(novo);
    limpar();
    if (novo === "escritorio") ir(null, null);
    else if (empresaId) ir(empresaId, null);
  }

  const dona = lugar === "empresa" ? empresaId : null;
  const atual = nivel?.caminho.at(-1) ?? null;
  const fechar = () => setAberta(false);

  return (
    <>
      <Button
        type="button"
        onClick={() => {
          setLugar("empresa");
          setEmpresaId("");
          limpar();
          setAberta(true);
        }}
      >
        <Plus size={14} aria-hidden /> Nova regra
      </Button>
      <Modal open={aberta} onClose={fechar} title="Em que pasta?" maxWidth="max-w-xl">
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!atual) return;
            setPasta(atual.id);
            fechar();
          }}
        >
          <RadioGroup
            aria-label="De quem é a pasta"
            valor={lugar}
            onChange={escolherLugar}
            colunas="sm:grid-cols-2"
            opcoes={[
              { valor: "empresa", rotulo: "De uma empresa", descricao: "As pastas de um cliente" },
              { valor: "escritorio", rotulo: "Do escritório", descricao: "As pastas internas, sem empresa" },
            ]}
          />
          {lugar === "empresa" && (
            <CampoForm label="Empresa" htmlFor="nova-regra-empresa" required>
              <CampoDeEmpresa
                id="nova-regra-empresa"
                opcoes={empresas}
                value={empresaId}
                required
                onChange={(id) => {
                  setEmpresaId(id);
                  limpar();
                  if (id) ir(id, null);
                }}
              />
            </CampoForm>
          )}
          {nivel && (
            <div className="flex flex-col gap-2" aria-busy={carregando}>
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 text-label font-medium text-fg wrap-anywhere" aria-live="polite">
                  {atual ? nivel.caminho.map((p) => p.nome).join(" › ") : "Abra a pasta onde os arquivos chegam"}
                </p>
                {atual && (
                  <Button type="button" variant="ghost" size="xs" disabled={carregando} onClick={() => ir(dona, nivel.caminho.at(-2)?.id ?? null)}>
                    <Undo2 size={12} aria-hidden /> Voltar uma pasta
                  </Button>
                )}
              </div>
              {nivel.pastas.length === 0 ? (
                <VazioDeSecao>{atual ? "Não há pastas dentro desta." : "Nenhuma pasta para escolher aqui."}</VazioDeSecao>
              ) : (
                <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border" aria-label="Pastas">
                  {nivel.pastas.map((p) => (
                    <li key={p.id}>
                      <Button type="button" variant="ghost" className="w-full justify-start rounded-none" disabled={carregando} onClick={() => ir(dona, p.id)}>
                        <Folder size={16} className="shrink-0 text-fg-muted" aria-hidden />
                        <span className="min-w-0 flex-1 truncate text-left">{p.nome}</span>
                        {p.comRegra && <Selo tom="marca">Com regra</Selo>}
                        <ChevronRight size={14} className="shrink-0 text-fg-muted" aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {atual && !nivel.podeEscolher && <Aviso tom="neutro">Só quem coordena um dos setores desta pasta cria uma regra nela.</Aviso>}
            </div>
          )}
          {carregando && !nivel && <VazioDeSecao anunciar>Abrindo as pastas…</VazioDeSecao>}
          <FormFooter pending={false} submitLabel={atual ? `Usar “${atual.nome}”` : "Usar esta pasta"} submitDisabled={!atual || !nivel?.podeEscolher || carregando} onCancel={fechar} erro={erro ?? undefined} />
        </form>
      </Modal>
      {pasta && <RegrasDaPasta key={pasta} pastaId={pasta} onClose={() => setPasta(null)} />}
    </>
  );
}
