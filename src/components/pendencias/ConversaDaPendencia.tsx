import { Paperclip } from "lucide-react";
import { formatInstantDateTime } from "@/lib/format";
import { formatarBytes } from "@/lib/fileSize";
import type { AnexoDaConversa, MensagemDaConversa } from "@/lib/financeiro/pendencias/consultas";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

function ListaDeAnexos({ anexos, baseDoDownload }: { anexos: AnexoDaConversa[]; baseDoDownload: string }) {
  if (anexos.length === 0) return null;
  return (
    <ul className="mt-2 flex flex-col gap-1">
      {anexos.map((a) => (
        <li key={a.id}>
          <a
            href={`${baseDoDownload}/${a.id}`}
            className="inline-flex items-center gap-1.5 text-fs-2 text-brand hover:underline break-all"
          >
            <Paperclip size={12} className="shrink-0" /> {a.fileName}
            <span className="text-fg-muted">· {formatarBytes(a.sizeBytes)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * A conversa em ordem de chegada, com os anexos de cada mensagem.
 *
 * Serve as duas telas: `baseDoDownload` aponta para a rota de quem está vendo
 * (interna ou do portal), porque cada rota confere o próprio escopo e um link
 * para a rota errada simplesmente não abriria.
 *
 * A `abertura` é o pedido que começou a pendência. Sem ela, o mesmo componente
 * desenha a conversa livre com o cliente, que não começa por pedido nenhum.
 */
export function ConversaDaPendencia({
  abertura = null,
  mensagens,
  baseDoDownload,
  ladoDeQuemVe,
}: {
  abertura?: { descricao: string | null; anexos: AnexoDaConversa[]; por: string; em: Date } | null;
  /** `interna` só chega do lado da equipe (notas da solicitação, que o cliente nunca recebe). */
  mensagens: (MensagemDaConversa & { interna?: boolean })[];
  baseDoDownload: string;
  ladoDeQuemVe: "EQUIPE" | "CLIENTE";
}) {
  // Mensagem é bloco de leitura (08/10/2026): `rounded-lg`, como os cartões da
  // tela (o `rounded-md` é o raio de controle), e o corpo em 15px, o papel de
  // mensagem e feed na escala — era 13px. Autor e hora seguem em 11px.
  return (
    <ol className="flex flex-col gap-3">
      {abertura && (
      <li className="rounded-lg border border-border bg-surface px-4 py-3">
        <p className="text-micro text-fg-muted">
          {abertura.por} · abriu em {formatInstantDateTime(abertura.em)}
        </p>
        {abertura.descricao ? (
          <p className="mt-1.5 text-body whitespace-pre-wrap break-words">{abertura.descricao}</p>
        ) : (
          <VazioDeSecao>Sem descrição.</VazioDeSecao>
        )}
        <ListaDeAnexos anexos={abertura.anexos} baseDoDownload={baseDoDownload} />
      </li>
      )}
      {mensagens.map((m) => {
        const minha = m.lado === ladoDeQuemVe;
        return (
          <li
            key={m.id}
            className={`rounded-lg border px-4 py-3 ${
              m.interna ? "border-warning/40 bg-warning-bg ml-6" : minha ? "border-brand/30 bg-brand/5 ml-6" : "border-border bg-surface mr-6"
            }`}
          >
            <p className="text-micro text-fg-muted">
              {m.autorNome} · {m.interna ? "nota interna, o cliente não vê" : m.lado === "EQUIPE" ? "equipe" : "cliente"} ·{" "}
              {formatInstantDateTime(m.criadaEm)}
            </p>
            {m.corpo && <p className="mt-1.5 text-body whitespace-pre-wrap break-words">{m.corpo}</p>}
            <ListaDeAnexos anexos={m.anexos} baseDoDownload={baseDoDownload} />
          </li>
        );
      })}
    </ol>
  );
}
