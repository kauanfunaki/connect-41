"use client";

// Os botões da tela das inscrições estaduais (16/12/2026, MEL-1371): ligar,
// desligar, "Atualizar agora", aplicar a conferência recusada pelo efeito na
// carteira e usar a inscrição que a Receita tem para o CNPJ.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Power, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { useToast } from "@/components/ui/Toast";
import { conferirAgora, definirRotinaDaIE, usarInscricaoSugerida } from "@/app/(app)/licencas/inscricao-estadual/actions";

type Resultado = { ok: true; texto: string } | { ok: false; erro: string };

/** Roda a action, mostra o que voltou e recarrega a lista. */
function useAcao() {
  const router = useRouter();
  const toast = useToast();
  const [pendente, startTransition] = useTransition();
  const agir = (acao: () => Promise<Resultado>, depois?: () => void) =>
    startTransition(async () => {
      const r = await acao();
      if (r.ok) toast.success(r.texto);
      else toast.error(r.erro);
      depois?.();
      router.refresh();
    });
  return { pendente, agir };
}

/** Liga a conferência diária e já faz a primeira. */
export function LigarConferencia() {
  const { pendente, agir } = useAcao();
  return (
    <Button loading={pendente} loadingLabel="Conferindo…" onClick={() => agir(() => definirRotinaDaIE(true))}>
      Ligar a conferência diária
    </Button>
  );
}

/** "Atualizar agora" e, no "⋯", "Desligar", da coordenação, no cabeçalho. */
export function AcoesDaConferencia({ andando }: { andando: boolean }) {
  const atualizar = useAcao();
  const desligar = useAcao();
  const [aberto, setAberto] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <MenuDeMaisAcoes rotulo="Mais ações da conferência" size="md" width={230} sempreMenu>
        {({ close }) => (
          <ItemDoMenu
            danger
            icone={<Power />}
            onClick={() => {
              close();
              setAberto(true);
            }}
          >
            Desligar a conferência
          </ItemDoMenu>
        )}
      </MenuDeMaisAcoes>
      <Button
        variant="secondary"
        size="sm"
        disabled={andando}
        loading={atualizar.pendente}
        loadingLabel="Conferindo…"
        onClick={() => atualizar.agir(() => conferirAgora(false))}
      >
        <RefreshCw size={14} aria-hidden /> Atualizar agora
      </Button>
      <ConfirmDialog
        open={aberto}
        title="Desligar a conferência diária?"
        description="As mudanças de situação na Receita do PR deixam de ser avisadas. O que já foi lido continua na tela, e dá para ligar de novo."
        confirmLabel="Desligar"
        pending={desligar.pendente}
        onConfirm={() => desligar.agir(() => definirRotinaDaIE(false), () => setAberto(false))}
        onCancel={() => setAberto(false)}
      />
    </div>
  );
}

/** A recusa foi pelo efeito na carteira: quem conferiu na Receita manda aplicar. */
export function AplicarAssimMesmo() {
  const { pendente, agir } = useAcao();
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button variant="secondary" size="xs" onClick={() => setAberto(true)}>
        Já conferi, aplicar
      </Button>
      <ConfirmDialog
        open={aberto}
        title="Aplicar a conferência de hoje?"
        description="O Connect baixa o arquivo de novo e grava a situação que ele trouxer, mesmo com muitas empresas mudando de uma vez. Aplique só depois de conferir algumas delas na Receita do PR."
        confirmLabel="Aplicar"
        pending={pendente}
        onConfirm={() => agir(() => conferirAgora(true), () => setAberto(false))}
        onCancel={() => setAberto(false)}
      />
    </>
  );
}

type Sugestao = { companyId: string; empresa: string; sugestao: string; formatada: string; atual: string | null };

/** A inscrição ativa do mesmo CNPJ passa para o cadastro, com confirmação. */
export function UsarSugestao({ companyId, empresa, sugestao, formatada, atual }: Sugestao) {
  const { pendente, agir } = useAcao();
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button variant="secondary" size="xs" onClick={() => setAberto(true)}>
        Usar {formatada}
      </Button>
      <ConfirmDialog
        open={aberto}
        title={atual ? "Trocar a inscrição do cadastro?" : "Pôr a inscrição no cadastro?"}
        description={`${empresa}: ${atual ? `sai ${atual} e entra ${formatada}` : `entra ${formatada}`}. É a inscrição ativa deste CNPJ no arquivo da Receita do PR.`}
        confirmLabel="Usar esta inscrição"
        pending={pendente}
        onConfirm={() => agir(() => usarInscricaoSugerida(companyId, sugestao), () => setAberto(false))}
        onCancel={() => setAberto(false)}
      />
    </>
  );
}
