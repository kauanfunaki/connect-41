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
import { Aviso } from "@/components/ui/Aviso";
import { EmpresasForaDoConnect } from "@/components/contatos/EmpresasForaDoConnect";
import type { EmpresasDaPrevia } from "@/lib/contatos/empresasDoAcessorias";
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
 * grupo recolhido com a contagem na linha, e o "Trazer". As caixas dos
 * nomes genéricos e do BPO refazem a prévia pelo endereço, para os números serem os do servidor.
 */
export function PreviaDosContatos({
  empresas,
  plano,
  empresasDaPrevia,
  erro,
  comGenericos,
  comBpo,
  confirmar,
  cadastrar,
  descartar,
}: {
  empresas: number;
  plano: PlanoDosContatos;
  /** As que só estão no Acessórias e as que esta prévia já cadastrou (FUN-1388). */
  empresasDaPrevia: EmpresasDaPrevia;
  /** Por que o último cadastro de empresas parou. */
  erro: string | null;
  comGenericos: boolean;
  comBpo: boolean;
  confirmar: Acao;
  cadastrar: (cnpjs: string[]) => Promise<{ error: string } | null>;
  descartar: Acao;
}) {
  const router = useRouter();
  const { dialog, requestConfirm } = useConfirm();
  const [trocando, startTransition] = useTransition();
  const [caixas, setCaixas] = useState({ genericos: comGenericos, bpo: comBpo });
  const trocar = (depois: typeof caixas) => {
    setCaixas(depois);
    const q = [depois.genericos && "genericos=1", depois.bpo && "bpo=1"].filter(Boolean).join("&");
    startTransition(() => router.replace(q ? `/contatos/importar?${q}` : "/contatos/importar", { scroll: false }));
  };
  const nadaAFazer = plano.criar.length === 0 && plano.ligar.length === 0 && plano.completar.length === 0;

  const motivos = new Map<MotivoDoDescarte, PlanoDosContatos["descartados"]>();
  // Os de empresa que não está no Connect aparecem por empresa, no bloco delas.
  for (const d of plano.descartados) if (d.motivo !== "fora_do_connect") motivos.set(d.motivo, [...(motivos.get(d.motivo) ?? []), d]);
  const paraCadastrar = empresasDaPrevia.fora.filter((e) => !e.existente && e.contatos > 0).length;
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
                    description: `${n(plano.criar.length, "contato novo", "contatos novos")}, ${n(plano.ligar.length, "ligação", "ligações")} com empresas e ${n(plano.completar.length, "contato completado", "contatos completados")}. Eles entram sem papel: “Recebe guias” você marca depois, em Contatos.${paraCadastrar > 0 ? ` ${n(paraCadastrar, "empresa com contato ainda não está", "empresas com contatos ainda não estão")} no Connect, e os contatos dela${paraCadastrar === 1 ? "" : "s"} não entram agora.` : ""}`,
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
        {erro && <Aviso tom="atencao">O cadastro das empresas parou: {erro} As que faltam continuam na lista.</Aviso>}
        {empresasDaPrevia.cadastradas.length > 0 && (
          <BlocoRecolhivel titulo="Empresas cadastradas agora" resumo={String(empresasDaPrevia.cadastradas.length)}>
            <ul className="flex flex-col divide-y divide-border">
              {empresasDaPrevia.cadastradas.map((e) => (
                <li key={e.href} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                  <Button variant="link" href={e.href} className="min-w-0 break-words text-left">
                    {e.nome}
                  </Button>
                  <span className="min-w-0 break-words text-helper text-fg-muted sm:text-right">{e.nota ? `Confira: ${e.nota}` : "Cadastro completo"}</span>
                </li>
              ))}
            </ul>
          </BlocoRecolhivel>
        )}
        {empresasDaPrevia.fora.length > 0 && <EmpresasForaDoConnect empresas={empresasDaPrevia.fora} cadastrar={cadastrar} />}
        {plano.genericosComEmail > 0 && (
          <Checkbox
            label={`Trazer também os de nome só de função ou sem sobrenome que têm e-mail (${plano.genericosComEmail})`}
            checked={caixas.genericos}
            disabled={trocando}
            onChange={(e) => trocar({ ...caixas, genericos: e.target.checked })}
          />
        )}
        {plano.doBpo > 0 && (
          <Checkbox
            label={`Trazer também os contatos do BPO (${n(plano.doBpo, "pessoa", "pessoas")})`}
            helper="Para a empresa sem contato do cliente, é quem recebe a guia. Cada pessoa entra uma vez, ligada às empresas dela. Depois, busque “41bpo” em Contatos para marcar “Recebe guias”."
            checked={caixas.bpo}
            disabled={trocando}
            onChange={(e) => trocar({ ...caixas, bpo: e.target.checked })}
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
