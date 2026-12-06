import { formatarBytes } from "@/lib/fileSize";
import { abreDiaNovo, diaDaConversa, horaDaConversa } from "@/lib/conversas/dias";
import { AnexoNaBolha, BolhaDaConversa, NotaInternaNaConversa, SeparadorDeDia, TextoDaBolha } from "@/components/shared/PecasDaConversa";
import type { AnexoDaConversa, MensagemDaConversa } from "@/lib/financeiro/pendencias/consultas";

type Lado = "EQUIPE" | "CLIENTE";

function Anexos({ anexos, baseDoDownload }: { anexos: AnexoDaConversa[]; baseDoDownload: string }) {
  if (anexos.length === 0) return null;
  return (
    <div className="mt-1 flex flex-col">
      {anexos.map((a) => (
        <AnexoNaBolha key={a.id} href={`${baseDoDownload}/${a.id}`} nome={a.fileName} detalhe={formatarBytes(a.sizeBytes)} />
      ))}
    </div>
  );
}

/**
 * A conversa em ordem de chegada, com os anexos de cada mensagem.
 *
 * Desde 06/12/2026 (MEL-1138) em bolhas, com as peças de conversa do Connect
 * (`shared/PecasDaConversa`), as mesmas do Atendimento e do WhatsApp do
 * Recrutamento: quem vê fica à direita, o outro lado à esquerda, a nota
 * interna tracejada na largura toda e a data no separador do dia. Era um feed
 * de blocos largos com "autor · lado · data e hora" em cada um.
 *
 * Serve a equipe e o portal: `baseDoDownload` aponta para a rota de quem está
 * vendo (interna ou do portal), porque cada rota confere o próprio escopo e um
 * link para a rota errada simplesmente não abriria.
 *
 * A `abertura` é o pedido que começou a pendência ou a solicitação, e `lado` é
 * quem pediu. Sem ela, o mesmo componente desenha a conversa livre com o
 * cliente, que não começa por pedido nenhum.
 *
 * `moldura`: sozinha na página (portal, processo), a conversa vem num fundo
 * próprio; dentro da `AreaDaConversa`, que já tem fundo e rola, vem sem.
 */
export function ConversaDaPendencia({
  abertura = null,
  mensagens,
  baseDoDownload,
  ladoDeQuemVe,
  moldura = true,
}: {
  abertura?: { descricao: string | null; anexos: AnexoDaConversa[]; por: string; em: Date; lado?: Lado } | null;
  /** `interna` só chega do lado da equipe (notas da solicitação, que o cliente nunca recebe). */
  mensagens: (MensagemDaConversa & { interna?: boolean })[];
  baseDoDownload: string;
  ladoDeQuemVe: Lado;
  moldura?: boolean;
}) {
  const rotuloDoLado = (lado: Lado) => (lado === "EQUIPE" ? "equipe" : "cliente");
  // A abertura sem lado (telas que ainda não dizem quem pediu) fica do lado de quem vê.
  const ladoDaAbertura = abertura?.lado ?? ladoDeQuemVe;
  return (
    <ol className={`flex flex-col gap-2.5 ${moldura ? "rounded-lg border border-border-soft bg-canvas/50 p-3 sm:p-4" : ""}`.trim()}>
      {abertura && (
        <>
          <SeparadorDeDia como="li">{diaDaConversa(abertura.em)}</SeparadorDeDia>
          <BolhaDaConversa
            como="li"
            lado={ladoDaAbertura === ladoDeQuemVe ? "saida" : "entrada"}
            autor={`${abertura.por} · ${rotuloDoLado(ladoDaAbertura)} · abriu o pedido`}
            hora={horaDaConversa(abertura.em)}
          >
            {abertura.descricao ? <TextoDaBolha>{abertura.descricao}</TextoDaBolha> : <TextoDaBolha discreto>Sem descrição.</TextoDaBolha>}
            <Anexos anexos={abertura.anexos} baseDoDownload={baseDoDownload} />
          </BolhaDaConversa>
        </>
      )}
      {mensagens.map((m, i) => {
        const separa = abreDiaNovo(m.criadaEm, i > 0 ? mensagens[i - 1]!.criadaEm : (abertura?.em ?? null));
        const conteudo = (
          <>
            {m.corpo && <TextoDaBolha>{m.corpo}</TextoDaBolha>}
            <Anexos anexos={m.anexos} baseDoDownload={baseDoDownload} />
          </>
        );
        return [
          separa && <SeparadorDeDia key={`dia-${m.id}`} como="li">{diaDaConversa(m.criadaEm)}</SeparadorDeDia>,
          m.interna ? (
            <NotaInternaNaConversa key={m.id} como="li" autor={m.autorNome} hora={horaDaConversa(m.criadaEm)}>
              {conteudo}
            </NotaInternaNaConversa>
          ) : (
            <BolhaDaConversa
              key={m.id}
              como="li"
              lado={m.lado === ladoDeQuemVe ? "saida" : "entrada"}
              autor={`${m.autorNome} · ${rotuloDoLado(m.lado)}`}
              hora={horaDaConversa(m.criadaEm)}
            >
              {conteudo}
            </BolhaDaConversa>
          ),
        ];
      })}
    </ol>
  );
}
