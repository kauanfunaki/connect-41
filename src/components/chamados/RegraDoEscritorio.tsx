"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Info } from "lucide-react";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { FormFooter } from "@/components/ui/FormFooter";
import { Aviso } from "@/components/ui/Aviso";
import { SecaoDeConfiguracao } from "@/components/configuracoes/SecaoDeConfiguracao";
import { acessoDosChamados } from "@/app/(app)/chamados/actions";
import { OPCOES_DE_QUEM_ABRE, OPCOES_DE_QUEM_VE, type QuemAbre, type QuemVe, type RegraDoEscritorio } from "@/lib/chamados/regraDoEscritorio";

/**
 * "Quem abre e quem vê" (04/12/2026, Ajustes Gerais 2, ponto 13, alternativa
 * A, FUN-1071): a regra do escritório inteiro, em duas perguntas com cartões
 * de escolha, cada um dizendo o que acontece. Mora na aba Acesso da
 * configuração dos chamados, ao lado de "Quem atende".
 *
 * Quem atende, o administrador e a Diretoria continuam vendo tudo; a
 * aprovação de cada categoria continua valendo, depois desta.
 */
export function RegraDoEscritorioDosChamados({ regra, editavel, categoriasComAprovacao }: { regra: RegraDoEscritorio; editavel: boolean; categoriasComAprovacao: number }) {
  const router = useRouter();
  const [quemAbre, setQuemAbre] = useState<QuemAbre>(regra.quemAbre);
  const [quemVe, setQuemVe] = useState<QuemVe>(regra.quemVe);
  const [busy, setBusy] = useState(false), [erro, setErro] = useState(""), [ok, setOk] = useState(false);
  const mudou = quemAbre !== regra.quemAbre || quemVe !== regra.quemVe;
  function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(""); setOk(false); setBusy(true);
    void acessoDosChamados({ quemAbre, quemVe })
      .then(r => { if (!r.ok) setErro(r.error); else { setOk(true); router.refresh(); } })
      .catch(() => setErro("Falha ao salvar."))
      .finally(() => setBusy(false));
  }
  return <SecaoDeConfiguracao
    id="quem-abre-e-quem-ve"
    titulo="Quem abre e quem vê"
    descricao="Vale para o escritório inteiro. Quem atende os chamados, o administrador e a Diretoria continuam vendo tudo."
    className="h-full"
  >
    <form onSubmit={salvar} className="flex flex-1 flex-col">
      <fieldset disabled={busy || !editavel} className="flex flex-1 flex-col gap-5">
        <RadioGroup<QuemAbre>
          legenda="Quem pode abrir chamado"
          valor={quemAbre}
          onChange={v => { setQuemAbre(v); setOk(false); }}
          colunas="sm:grid-cols-3"
          opcoes={OPCOES_DE_QUEM_ABRE.map(o => ({ valor: o.valor, rotulo: o.rotulo, descricao: o.descricao }))}
        />
        <RadioGroup<QuemVe>
          legenda="Quem vê os chamados de um setor"
          valor={quemVe}
          onChange={v => { setQuemVe(v); setOk(false); }}
          colunas="sm:grid-cols-2"
          opcoes={OPCOES_DE_QUEM_VE.map(o => ({ valor: o.valor, rotulo: o.rotulo, descricao: o.descricao }))}
        />
        {quemAbre === "COM_APROVACAO" && (
          <Aviso tom="marca" icone={<Info size={16} />}>
            {categoriasComAprovacao > 0
              ? `${categoriasComAprovacao === 1 ? "A categoria" : `As ${categoriasComAprovacao} categorias`} com aprovação própria ${categoriasComAprovacao === 1 ? "continua pedindo a dela" : "continuam pedindo a delas"}, depois desta. `
              : ""}
            O coordenador que abre não passa pela aprovação do próprio setor.
          </Aviso>
        )}
        {editavel && (
          <div className="mt-auto">
            <FormFooter pending={busy} size="sm" submitLabel="Salvar" submitDisabled={!mudou} erro={erro || undefined}
              onCancel={mudou ? () => { setQuemAbre(regra.quemAbre); setQuemVe(regra.quemVe); } : undefined}
              nota={ok ? <span role="status" className="text-success-fg">Regra salva.</span> : undefined} />
          </div>
        )}
        {!editavel && <p className="text-helper text-fg-muted">Só o administrador do escritório altera.</p>}
      </fieldset>
    </form>
  </SecaoDeConfiguracao>;
}
