import Link from "next/link";
import { notFound } from "next/navigation";
import { Eye, Download, PenLine, Pencil, CalendarClock, BellRing, FileCheck } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canWrite, podeExcluir } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { isModuleEnabled } from "@/lib/modules";
import { nomeExibicao } from "@/lib/companyName";
import { formatInstantDate, formatInstantDateTime, formatInstantDateTimeComSegundos } from "@/lib/format";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { PageContainer } from "@/components/shared/PageContainer";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { DeleteButton } from "@/components/ui/DeleteButton";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { ResendRecipientButton } from "@/components/documentosCliente/ResendRecipientButton";
import { SendDocumentForm } from "@/components/documentosCliente/SendDocumentForm";
import { SeloDoEnvio } from "@/components/documentosCliente/SeloDoEnvio";
import { emailDoDestinatario, rotaDeEditarOEnvio, rotaDosEnvios, situacaoDoEnvio } from "@/lib/envios/regras";
import { emailsComPortal, pessoasNoPortal } from "@/lib/envios/consultas";
import { buscarContatosDoEnvio } from "@/lib/envios/contatosDoEnvio";
import { emailsDoAgendamento } from "@/lib/envios/agendamento";
import { textoDoLembrete } from "@/lib/envios/lembrete";
import {
  publicarDocumento,
  excluirDocumento,
  enviarDocumento,
  reenviarParaDestinatario,
  enviarAgendadoAgora,
  cancelarAgendamento,
} from "../actions";

export const dynamic = "force-dynamic";

/**
 * Um envio ao cliente: o conteúdo, como ele chega ao cliente (portal e
 * e-mail) e a prova de cada destinatário. Até 08/10/2026 morava em
 * /empresas/{id}/documentos-cliente/{docId}, que agora redireciona para cá.
 */
export default async function EnvioPage({
  params,
}: {
  params: Promise<{ docId: string }>;
}) {
  const { docId } = await params;
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  const canManage = canWrite(ctx.role);

  const prisma = getPrisma();
  const document = await prisma.clientDocument.findFirst({
    where: { id: docId, tenantId: ctx.tenantId, company: await scopedCompanyWhere(ctx) },
    include: {
      company: { select: { id: true, name: true, displayName: true, email: true } },
      createdBy: { select: { name: true } },
      recipients: {
        orderBy: { createdAt: "asc" },
        include: { views: { orderBy: { viewedAt: "desc" } } },
      },
    },
  });
  if (!document) notFound();

  const company = document.company;
  const companyId = company.id;
  const empresaNome = nomeExibicao(company);
  const [canalLigado, noPortal, comPortal, contatos] = await Promise.all([
    isModuleEnabled(ctx.tenantId, "portal_solicitacoes"),
    pessoasNoPortal(ctx.tenantId, company.id),
    emailsComPortal(ctx.tenantId, company.id, document.recipients.map((r) => r.email)),
    canManage ? buscarContatosDoEnvio(ctx.tenantId, company.id) : [],
  ]);
  // Quem recebe no "Publicar e enviar" (16/12/2026).
  const recebem = contatos.filter((c) => c.recebeGuias);
  const publicado = document.status === "PUBLISHED";
  // Envio agendado (22/10/2026): rascunho com data, que sai sozinho.
  const agendado = !publicado && !!document.scheduledFor;
  const emailsAgendados = emailsDoAgendamento(document.scheduledEmails);
  const lembrete = textoDoLembrete(document);

  // Como o cliente recebe: o portal (se o canal está ligado e a empresa tem
  // gente com acesso) e o e-mail, que segue para quem não tem portal.
  const pessoas = `${noPortal} ${noPortal === 1 ? "pessoa" : "pessoas"} do cliente`;
  const comoChega = !canalLigado
    ? "O portal não mostra envios neste escritório (o canal do portal está desligado): o cliente recebe pelo link do e-mail."
    : noPortal === 0
      ? "Esta empresa não tem ninguém com acesso ao portal: o cliente recebe pelo link do e-mail."
      : publicado
        ? `Publicado no portal: ${pessoas} veem este envio. Quem não tem portal recebe pelo link do e-mail.`
        : `Ao publicar, ${pessoas} passam a ver este envio no portal. Quem não tem portal recebe pelo link do e-mail.`;

  return (
    <PageContainer>
      <Breadcrumb
        items={[
          { label: "Envios ao cliente", href: rotaDosEnvios() },
          { label: empresaNome, href: rotaDosEnvios(companyId), truncate: true },
          { label: document.title, truncate: true },
        ]}
      />

      {/* A situação é Selo e vai no `meta`, embaixo do título, como nas outras
          fichas de registro; "Pede aceite" é categoria e segue no Badge
          (escolha 2A, 08/10/2026). */}
      <PageHeader
        title={document.title}
        subtitle={
          <>
            Para{" "}
            <Link href={`/empresas/${companyId}`} className="text-brand hover:underline">
              {empresaNome}
            </Link>{" "}
            · criado por {document.createdBy.name} em {formatInstantDate(document.createdAt)}
          </>
        }
        meta={
          <>
            <SeloDoEnvio situacao={situacaoDoEnvio(document)} />
            {document.requiresSignature && <Badge variant="info">Pede aceite</Badge>}
          </>
        }
        action={
          canManage &&
          document.status === "DRAFT" && (
            <div className="flex flex-wrap items-center gap-2">
              <Button href={rotaDeEditarOEnvio(document.id)} variant="secondary" size="sm">
                <Pencil size={14} />
                Editar
              </Button>
              {/* Rascunho: descarta quem escreveu, ou o administrador (13/10/2026). */}
              {document.recipients.length === 0 && (document.createdById === ctx.userId || podeExcluir(ctx)) && (
                <DeleteButton action={excluirDocumento.bind(null, document.id, companyId)} nome={document.title} />
              )}
              {agendado ? (
                <>
                  <ConfirmActionButton
                    action={cancelarAgendamento.bind(null, document.id, companyId)}
                    label="Cancelar agendamento"
                    title="Cancelar o agendamento?"
                    description="O envio volta a ser um rascunho comum: não sai sozinho, e os e-mails escolhidos no agendamento são esquecidos."
                    confirmLabel="Cancelar agendamento"
                    successMessage="Agendamento cancelado."
                  />
                  <ConfirmActionButton
                    action={enviarAgendadoAgora.bind(null, document.id, companyId)}
                    label="Enviar agora"
                    title="Enviar agora, sem esperar a data?"
                    description={`O envio é publicado já${
                      emailsAgendados.length ? ` e o e-mail sai para ${emailsAgendados.join(", ")}` : ""
                    }. Publicado, o conteúdo não pode mais ser editado.`}
                    confirmLabel="Enviar agora"
                    successMessage="Envio publicado."
                    variant="primary"
                  />
                </>
              ) : (
              /* Com confirmação desde 08/10/2026: publicar deixou de ser um passo
                  interno — o envio aparece na hora no portal do cliente. */
              <>
              <ConfirmActionButton
                action={publicarDocumento.bind(null, document.id, companyId, [])}
                label={recebem.length > 0 ? "Só publicar" : "Publicar"}
                title="Publicar este envio?"
                description={`${
                  canalLigado && noPortal > 0
                    ? `Ele aparece na hora no portal para ${pessoas}${document.requiresSignature ? ", e o aceite pendente entra no Início delas" : ""}.`
                    : "Depois de publicar, mande por e-mail a quem precisa receber."
                } Publicado, o conteúdo não pode mais ser editado.`}
                confirmLabel="Publicar"
                successMessage="Envio publicado."
                variant={recebem.length > 0 ? "secondary" : "primary"}
              />
              {recebem.length > 0 && (
                <ConfirmActionButton
                  action={publicarDocumento.bind(null, document.id, companyId, recebem.map((c) => c.id))}
                  label="Publicar e enviar"
                  title="Publicar e enviar por e-mail?"
                  description={`O e-mail sai para ${recebem.map((c) => `${c.nome} (${c.email})`).join(", ")}${
                    canalLigado && noPortal > 0 ? `, e o envio aparece no portal para ${pessoas}` : ""
                  }. Publicado, o conteúdo não pode mais ser editado.`}
                  confirmLabel="Publicar e enviar"
                  successMessage="Publicado e enviado por e-mail."
                  variant="primary"
                />
              )}
              </>
              )}
            </div>
          )
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          {agendado && document.scheduledFor && (
            <Card className="p-5">
              <h2 className="text-section font-semibold text-fg mb-1 flex items-center gap-2">
                <CalendarClock size={16} /> Agendado para {formatInstantDateTime(document.scheduledFor)}
              </h2>
              <p className="text-fs-2 text-fg-muted">
                Até lá o cliente não vê nada. Na hora, o envio é publicado no portal
                {emailsAgendados.length > 0 ? ` e o e-mail sai para ${emailsAgendados.join(", ")}.` : " (nenhum e-mail escolhido)."}{" "}
                {canManage && "Para mudar a data ou os e-mails, use Editar."}
              </p>
            </Card>
          )}

          <Card className="p-5">
            <h2 className="text-section font-semibold text-fg mb-4">Conteúdo</h2>
            <div
              className="text-fs-4 text-fg leading-relaxed [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_h2]:text-fs-6 [&_h2]:font-semibold"
              dangerouslySetInnerHTML={{ __html: document.bodyHtml }}
            />
            {document.fileName && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-fs-2 text-fg-muted mt-4 border-t border-border pt-3">
                <span className="min-w-0 truncate">Anexo: {document.fileName}</span>
                {/* A equipe também baixa o anexo (08/10/2026); não conta como abertura do cliente. */}
                <Button href={`/solicitacoes/envios/${document.id}/arquivo`} download variant="secondary" size="sm">
                  <Download size={13} /> Baixar
                </Button>
              </p>
            )}
          </Card>

          {canManage && publicado && (
            <Card className="p-5">
              <h2 className="text-section font-semibold text-fg mb-4">Enviar por e-mail</h2>
              <SendDocumentForm
                action={enviarDocumento}
                documentId={document.id}
                companyId={companyId}
                companyEmail={company.email}
                contatos={contatos}
                lembrete={document.reminderSentAt ? false : { dias: document.reminderDays }}
              />
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="text-section font-semibold text-fg mb-1">Prova de recebimento</h2>
            {/* O comprovante em PDF (22/10/2026): a mesma prova, num papel para guardar ou mandar. */}
            <div className="mt-3">
              <Button href={`/solicitacoes/envios/${document.id}/comprovante`} download variant="secondary" size="sm">
                <FileCheck size={13} /> Comprovante (PDF)
              </Button>
            </div>
            <p className={`text-fs-2 text-fg-secondary mt-2 ${lembrete || (publicado && document.scheduledFor) ? "" : "mb-4"}`}>{comoChega}</p>
            {publicado && document.scheduledFor && (
              <p className={`text-fs-2 text-fg-muted mt-1 flex items-center gap-1.5 ${lembrete ? "" : "mb-4"}`}>
                <CalendarClock size={12} /> Saiu agendado para {formatInstantDateTime(document.scheduledFor)}.
              </p>
            )}
            {lembrete && (
              <p className="text-fs-2 text-fg-muted mt-1 mb-4 flex items-center gap-1.5">
                <BellRing size={12} /> {lembrete}.
              </p>
            )}

            {document.recipients.length === 0 ? (
              <p className="text-fs-3 text-fg-muted">{publicado ? `Ninguém abriu ainda. Nenhum e-mail foi enviado${canManage ? ": use “Enviar por e-mail”" : ""}.` : agendado ? "Ainda não enviado (agendado)." : "Ainda não publicado."}</p>
            ) : (
              <div className="space-y-4">
                {document.recipients.map((r) => {
                  const viaPortal = !r.sentAt && comPortal.has(emailDoDestinatario(r.email));
                  return (
                    <div key={r.id} className="border border-border rounded-md p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-fs-3 text-fg font-medium truncate">{r.email}</p>
                        {canManage && (
                          <ResendRecipientButton action={reenviarParaDestinatario.bind(null, r.id, companyId)} />
                        )}
                      </div>
                      <p className="text-fs-1 text-fg-muted mt-1">
                        {r.sentAt
                          ? `enviado por e-mail em ${formatInstantDateTime(r.sentAt)}`
                          : viaPortal
                            ? "abriu pelo portal (sem e-mail)"
                            : "o e-mail não saiu — use Reenviar"}
                      </p>
                      {r.firstViewedAt ? (
                        <p className="text-fs-1 text-success-fg mt-0.5">
                          primeira visualização: {formatInstantDateTimeComSegundos(r.firstViewedAt)}
                        </p>
                      ) : (
                        <p className="text-fs-1 text-warning-fg mt-0.5">ainda não visualizado</p>
                      )}
                      {document.requiresSignature &&
                        (r.signedAt ? (
                          <p className="text-fs-1 text-success-fg mt-0.5 flex items-center gap-1.5">
                            <PenLine size={11} />
                            aceite de {r.signerName ?? "—"} em {formatInstantDateTimeComSegundos(r.signedAt)}
                          </p>
                        ) : (
                          <p className="text-fs-1 text-warning-fg mt-0.5">sem aceite</p>
                        ))}

                      {r.views.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-border space-y-1">
                          {r.views.slice(0, 5).map((v) => (
                            <p key={v.id} className="text-fs-1 text-fg-muted flex items-center gap-1.5">
                              {v.action === "VIEWED" ? <Eye size={11} /> : v.action === "SIGNED" ? <PenLine size={11} /> : <Download size={11} />}
                              {formatInstantDateTimeComSegundos(v.viewedAt)} · {v.ipAddress}
                            </p>
                          ))}
                          {r.views.length > 5 && (
                            <p className="text-fs-1 text-fg-muted">+ {r.views.length - 5} evento(s) anterior(es)</p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
