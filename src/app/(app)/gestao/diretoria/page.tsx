import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Briefcase, Megaphone } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { Selo } from "@/components/ui/Selo";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { DiretoriaDoResumo } from "@/components/gestao/DiretoriaDoResumo";
import { contextoDaGestao } from "@/lib/gestao/acesso";
import { isFullWrite } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { getPrisma } from "@/lib/prisma";
import { formatInstantDate, formatInstantDateTime } from "@/lib/format";
import { agruparPorProcesso, montarResumoDaDiretoria } from "@/lib/societario/paraDiretoria";
import { avisosParaDiretoria, diretoriaDoResumo } from "@/lib/societario/paraDiretoriaServidor";
import { HORA_DO_RESUMO } from "@/lib/societario/paraDiretoria";
import { temSmtpConfigurado } from "@/lib/email/sendMail";
import { salvarDiretoriaDoResumo } from "./actions";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

export const dynamic = "force-dynamic";

/** Quantos dias a visão mostra. */
const DIAS_NA_VISAO = 30;

/**
 * "Para a diretoria" na Gestão (02/12/2026, funcionalidade-989, CHA-22 do
 * Societário): os comentários marcados "Avisar a diretoria" nas tarefas do
 * quadro (só nos processos até 16/12/2026, MEL-1370), por tarefa, nos últimos 30 dias — o que os sócios
 * precisam saber, sem receber tudo. Embaixo, a prévia do resumo do dia, com o
 * que ainda não entrou em resumo, e quem recebe.
 *
 * O resumo sai por e-mail (02/12/2026, decisão do Kauan): em dia útil, a partir
 * das 17h, pelo SMTP do escritório (`enviarResumoDaDiretoria`, no agendador).
 */
export default async function ParaDiretoriaPage() {
  const g = await contextoDaGestao();
  if (!g) notFound();
  const { ctx } = g;
  const admin = isFullWrite(ctx.role);

  const [avisos, diretoria, pessoas, comSmtp, veAcompanhamento] = await Promise.all([
    avisosParaDiretoria(ctx.tenantId, { dias: DIAS_NA_VISAO }),
    diretoriaDoResumo(ctx.tenantId),
    admin
      ? getPrisma().user.findMany({ where: { tenantId: ctx.tenantId, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } })
      : Promise.resolve([]),
    temSmtpConfigurado(ctx.tenantId),
    // O acompanhamento dos processos (06/12/2026, MEL-1147): o atalho só para quem abre a tela.
    podeNoModulo(ctx, "societario_acompanhamento", "ver"),
  ]);
  const grupos = agruparPorProcesso(avisos).reverse();
  const pendentes = avisos.filter((a) => !a.resumidoEm);
  const hoje = formatInstantDate(new Date());
  // Os nomes de quem foi escolhido em cada comentário (16/12/2026, MEL-1370).
  const escolhidos = [...new Set(avisos.flatMap((a) => a.destinatarios ?? []))];
  const nomes = new Map(
    (escolhidos.length > 0 ? await getPrisma().user.findMany({ where: { tenantId: ctx.tenantId, id: { in: escolhidos } }, select: { id: true, name: true } }) : []).map((p) => [p.id, p.name]),
  );
  const resumo = montarResumoDaDiretoria(pendentes, hoje, process.env.APP_PUBLIC_URL ?? "");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-fs-3 text-fg-secondary">
          Os comentários do quadro marcados “Avisar a diretoria”, nos últimos {DIAS_NA_VISAO} dias.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-fs-2 text-fg-muted">
            {diretoria.length === 0 ? "Ninguém recebe o resumo ainda." : `Recebem: ${diretoria.map((p) => p.name).join(", ")}`}
          </span>
          {admin && <DiretoriaDoResumo escolhidos={diretoria} pessoas={pessoas} salvar={salvarDiretoriaDoResumo} />}
          {veAcompanhamento && (
            <Button href="/processos/acompanhamento" variant="secondary" size="sm">
              Acompanhamento dos processos
            </Button>
          )}
        </div>
      </div>

      {grupos.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Megaphone />}
            title="Nada para a diretoria"
            description="Quando alguém marcar “Avisar a diretoria” no comentário de uma tarefa do quadro, ele aparece aqui."
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {grupos.map((grupo) => (
            <Card key={grupo.href} className="p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <Briefcase size={16} aria-hidden className="text-fg-muted" />
                <h2 className="min-w-0 flex-1 truncate text-fs-4 font-semibold text-fg">
                  {grupo.numero != null ? `Processo nº ${grupo.numero} — ${grupo.titulo}` : grupo.titulo}
                </h2>
                <Button href={grupo.href} variant="secondary" size="xs">
                  Abrir <ArrowRight size={11} aria-hidden />
                </Button>
              </div>
              <ul className="flex flex-col divide-y divide-border">
                {[...grupo.avisos].reverse().map((a) => (
                  <li key={a.id} className="flex flex-col gap-0.5 py-2">
                    <span className="flex flex-wrap items-center gap-2 text-fs-2 text-fg-muted">
                      <b className="font-medium text-fg-secondary">{a.autor}</b> · {formatInstantDateTime(a.quando)}
                      {!a.resumidoEm && <Selo tom="marca">Novo</Selo>}
                      {a.destinatarios && <span>Para {a.destinatarios.map((id) => nomes.get(id)).filter(Boolean).join(", ") || "quem saiu da lista"}</span>}
                      <Link href={a.hrefDoCartao} className="text-brand hover:underline">
                        Ver no cartão
                      </Link>
                    </span>
                    <p className="text-body text-fg">{a.comentario}</p>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}

      <BlocoRecolhivel
        titulo="Prévia do resumo de hoje"
        resumo={resumo ? `${resumo.avisos} ${resumo.avisos === 1 ? "comentário" : "comentários"} em ${resumo.processos} ${resumo.processos === 1 ? "tarefa" : "tarefas"}` : "Nada novo"}
        className="bg-surface"
      >
        {comSmtp ? (
          <Aviso className="mb-3">
            O resumo sai por e-mail em dia útil, a partir das {HORA_DO_RESUMO}h. Cada pessoa recebe só os comentários marcados para ela; a prévia mostra todos.
          </Aviso>
        ) : (
          <Aviso tom="atencao" className="mb-3">
            O resumo sai pelo e-mail do escritório, que ainda não está configurado: sem ele, nada é enviado.{admin ? (
              <>
                {" "}
                <Link href="/admin/integracoes?integracao=smtp" className="font-medium underline">
                  Configurar o e-mail de envio
                </Link>
              </>
            ) : (
              " Peça ao administrador para configurar."
            )}
          </Aviso>
        )}
        {resumo ? (
          <div className="rounded-md border border-border bg-surface-hover p-3">
            <p className="mb-2 text-fs-3 font-semibold text-fg">{resumo.assunto}</p>
            <pre className="whitespace-pre-wrap font-sans text-fs-2 text-fg-secondary">{resumo.texto}</pre>
          </div>
        ) : (
          <VazioDeSecao>Nenhum comentário marcado desde o último resumo: hoje não haveria envio.</VazioDeSecao>
        )}
      </BlocoRecolhivel>
    </div>
  );
}
