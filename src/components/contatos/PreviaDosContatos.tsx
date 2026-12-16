"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileDown } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { useConfirm } from "@/components/ui/useConfirm";
import { useToast } from "@/components/ui/Toast";
import { ROTULO_DO_DESCARTE, type MotivoDoDescarte, type PlanoDosContatos } from "@/lib/contatos/acessorias";

type Acao = () => Promise<{ error: string } | null>;

/** Quantas linhas cada lista da prévia mostra; a contagem é sempre a inteira. */
const TETO_DA_LISTA = 100;

export function ComecarImportacao({ acao }: { acao: Acao }) {
  const [pendente, startTransition] = useTransition();
  const toast = useToast();
  return (
    <Button
      loading={pendente}
      loadingLabel="Começando…"
      onClick={() =>
        startTransition(async () => {
          const r = await acao();
          if (r) toast.error(r.error);
        })
      }
    >
      <FileDown size={14} /> Montar a prévia
    </Button>
  );
}

function Lista({ linhas, total }: { linhas: { chave: string; nome: string; detalhe: string }[]; total: number }) {
  return (
    <>
      <ul className="flex flex-col divide-y divide-border">
        {linhas.map((l) => (
          <li key={l.chave} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
            <span className="min-w-0 break-words text-body text-fg">{l.nome}</span>
            <span className="min-w-0 break-words text-helper text-fg-muted sm:text-right">{l.detalhe}</span>
          </li>
        ))}
      </ul>
      {total > linhas.length && (
        <p className="pt-2 text-helper text-fg-muted">
          Os primeiros {linhas.length} de {total}.
        </p>
      )}
    </>
  );
}

const dados = (c: { email: string | null; telefone: string | null }) => [c.email, c.telefone].filter(Boolean).join(" · ");

/**
 * A prévia do que vem do Acessórias (16/12/2026, FUN-1372): os totais, cada
 * grupo recolhido com a contagem na linha, e o "Trazer". A caixa dos nomes
 * genéricos refaz a prévia pelo endereço, para os números serem os do servidor.
 */
export function PreviaDosContatos({ empresas, plano, comGenericos, confirmar, descartar }: { empresas: number; plano: PlanoDosContatos; comGenericos: boolean; confirmar: Acao; descartar: Acao }) {
  const router = useRouter();
  const { dialog, requestConfirm } = useConfirm();
  const [trocando, startTransition] = useTransition();
  const [marcado, setMarcado] = useState(comGenericos);
  const nadaAFazer = plano.criar.length === 0 && plano.ligar.length === 0 && plano.completar.length === 0;

  const motivos = new Map<MotivoDoDescarte, PlanoDosContatos["descartados"]>();
  for (const d of plano.descartados) motivos.set(d.motivo, [...(motivos.get(d.motivo) ?? []), d]);
  const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;

  return (
    <div className="flex flex-col gap-4">
      <FaixaDeTotais
        itens={[
          { rotulo: "Contatos novos", valor: String(plano.criar.length), detalhe: `de ${n(empresas, "empresa lida", "empresas lidas")}` },
          { rotulo: "Ligados a mais uma empresa", valor: String(plano.ligar.length) },
          { rotulo: "Completados", valor: String(plano.completar.length), detalhe: "só o que estava vazio" },
          { rotulo: "Ficam de fora", valor: String(plano.descartados.length), detalhe: `${n(plano.iguais, "já estava igual", "já estavam iguais")}` },
        ]}
      />

      <SecaoDaTela
        id="previa-dos-contatos"
        titulo="Prévia"
        descricao="Nada foi gravado ainda. O que a equipe já preencheu no Connect não muda."
        acao={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              onClick={() => requestConfirm({ title: "Descartar a prévia?", description: "Nada foi gravado. Para trazer depois, a leitura começa de novo.", confirmLabel: "Descartar", destructive: true }, descartar)}
            >
              Descartar
            </Button>
            <Button
              disabled={nadaAFazer || trocando}
              onClick={() =>
                requestConfirm(
                  {
                    title: "Trazer os contatos?",
                    description: `${n(plano.criar.length, "contato novo", "contatos novos")}, ${n(plano.ligar.length, "ligação", "ligações")} com empresas e ${n(plano.completar.length, "contato completado", "contatos completados")}. Eles entram sem papel: “Recebe guias” você marca depois, em Contatos.`,
                    confirmLabel: "Trazer",
                  },
                  confirmar
                )
              }
            >
              Trazer
            </Button>
          </div>
        }
      >
        {plano.genericosComEmail > 0 && (
          <Checkbox
            label={`Trazer também os de nome só de função ou sem sobrenome que têm e-mail (${plano.genericosComEmail})`}
            checked={marcado}
            disabled={trocando}
            onChange={(e) => {
              setMarcado(e.target.checked);
              startTransition(() => router.replace(e.target.checked ? "/contatos/importar?genericos=1" : "/contatos/importar", { scroll: false }));
            }}
          />
        )}
        {nadaAFazer && <p className="text-body text-fg-secondary">Os contatos do Acessórias que servem já estão no Connect.</p>}
        {plano.criar.length > 0 && (
          <BlocoRecolhivel titulo="Contatos novos" resumo={String(plano.criar.length)}>
            <Lista
              total={plano.criar.length}
              linhas={plano.criar.slice(0, TETO_DA_LISTA).map((c, i) => ({ chave: String(i), nome: c.nome, detalhe: `${dados(c)} · ${c.empresas.map((e) => e.nome).join(", ")}` }))}
            />
          </BlocoRecolhivel>
        )}
        {plano.ligar.length > 0 && (
          <BlocoRecolhivel titulo="Já existem e ganham mais uma empresa" resumo={String(plano.ligar.length)}>
            <Lista total={plano.ligar.length} linhas={plano.ligar.slice(0, TETO_DA_LISTA).map((l) => ({ chave: `${l.contactId}|${l.empresa.id}`, nome: l.nome, detalhe: l.empresa.nome }))} />
          </BlocoRecolhivel>
        )}
        {plano.completar.length > 0 && (
          <BlocoRecolhivel titulo="Já existem e ganham o que faltava" resumo={String(plano.completar.length)}>
            <Lista total={plano.completar.length} linhas={plano.completar.slice(0, TETO_DA_LISTA).map((c) => ({ chave: c.contactId, nome: c.nome, detalhe: dados(c) }))} />
          </BlocoRecolhivel>
        )}
        {[...motivos].map(([motivo, lista]) => (
          <BlocoRecolhivel key={motivo} titulo={`Fora: ${ROTULO_DO_DESCARTE[motivo].toLocaleLowerCase("pt-BR")}`} resumo={String(lista.length)}>
            <Lista
              total={lista.length}
              linhas={lista.slice(0, TETO_DA_LISTA).map((d, i) => ({ chave: String(i), nome: d.nome || "(sem nome)", detalhe: [d.email, d.empresa].filter(Boolean).join(" · ") }))}
            />
          </BlocoRecolhivel>
        ))}
      </SecaoDaTela>
      {dialog}
    </div>
  );
}
