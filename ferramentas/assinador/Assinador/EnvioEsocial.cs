using System.Net;
using System.Security.Cryptography.X509Certificates;
using System.Xml;

namespace Assinador;

/// <summary>
/// O envio dos lotes de eventos do DP 2 ao eSocial e a consulta do retorno
/// (07/12/2026, funcionalidade-668), pelo Pacote de Comunicação (WSDL v1_1_0,
/// lote v1_1_1) e pelo Manual do Desenvolvedor v1.16:
/// - cada evento é assinado (XMLDSig, como as consultas) e vai num lote de até 50, do mesmo grupo;
/// - o eSocial devolve o protocolo; o resultado de cada evento (recibo ou ocorrências) vem depois, na consulta do lote.
///
/// AMBIENTE PELO PEDIDO (FUN-1353, decisão do Victor em 15/12/2026): o Connect
/// diz o ambiente (`ambiente` "1" = produção, "2" = produção restrita); sem ele,
/// vale "2", como antes (07/12/2026, funcionalidade-668), para o Connect antigo
/// não mandar nada para a produção sem querer. Todo evento do lote precisa
/// trazer o mesmo tpAmb do ambiente pedido.
/// </summary>
internal static class EnvioEsocial
{
    public const string RestritaEnvio = "https://webservices.producaorestrita.esocial.gov.br/servicos/empregador/enviarloteeventos/WsEnviarLoteEventos.svc";
    public const string RestritaConsultaLote = "https://webservices.producaorestrita.esocial.gov.br/servicos/empregador/consultarloteeventos/WsConsultarLoteEventos.svc";
    // Produção (Manual do Desenvolvedor do eSocial, endereços dos serviços): o envio e a consulta ficam em hosts diferentes.
    public const string ProducaoEnvio = "https://webservices.envio.esocial.gov.br/servicos/empregador/enviarloteeventos/WsEnviarLoteEventos.svc";
    public const string ProducaoConsultaLote = "https://webservices.consulta.esocial.gov.br/servicos/empregador/consultarloteeventos/WsConsultarLoteEventos.svc";

    private const string NsServicoEnvio = "http://www.esocial.gov.br/servicos/empregador/lote/eventos/envio/v1_1_0";
    private const string NsServicoConsulta = "http://www.esocial.gov.br/servicos/empregador/lote/eventos/envio/consulta/retornoProcessamento/v1_1_0";
    private const string NsLote = "http://www.esocial.gov.br/schema/lote/eventos/envio/v1_1_1";
    private const string NsConsultaLote = "http://www.esocial.gov.br/schema/lote/eventos/envio/consulta/retornoProcessamento/v1_0_0";

    /// <summary>tpAmb 1 = produção.</summary>
    public const string AmbienteProducao = "1";

    /// <summary>tpAmb 2 = produção restrita, o padrão quando o pedido não diz o ambiente.</summary>
    public const string AmbientePadrao = "2";

    /// <summary>O ambiente do pedido ("1" ou "2"); vazio vale "2". Outro valor é recusado.</summary>
    internal static string Ambiente(string? pedido)
    {
        var a = pedido?.Trim();
        if (string.IsNullOrEmpty(a)) return AmbientePadrao;
        if (a is AmbienteProducao or AmbientePadrao) return a;
        throw new ErroParaOConnect("Ambiente do eSocial inválido (1 = produção, 2 = produção restrita).");
    }

    /// <summary>O nome do ambiente na resposta ao Connect.</summary>
    internal static string NomeDoAmbiente(string ambiente) => ambiente == AmbienteProducao ? "producao" : "producao-restrita";

    private static string Descricao(string ambiente) => ambiente == AmbienteProducao ? "produção (tpAmb 1)" : "produção restrita (tpAmb 2)";

    internal static string UrlDoEnvio(string ambiente) => ambiente == AmbienteProducao ? ProducaoEnvio : RestritaEnvio;

    internal static string UrlDaConsultaDoLote(string ambiente) => ambiente == AmbienteProducao ? ProducaoConsultaLote : RestritaConsultaLote;

    public sealed record EventoParaEnviar(string Id, string Xml);

    public sealed record Ocorrencia(string? Codigo, string? Descricao, string? Tipo, string? Localizacao);

    public sealed record RespostaDoEnvio(int CdResposta, string DescResposta, string? Protocolo, List<Ocorrencia> Ocorrencias);

    /// <summary>Totalizadores: o XML de cada S-5001/S-5002/S-5003/S-5011/S-5013 que veio no &lt;tot&gt; do evento.</summary>
    public sealed record RetornoDoEvento(string Id, int CdResposta, string DescResposta, string? NrRecibo, List<Ocorrencia> Ocorrencias, List<string> Totalizadores);

    public sealed record RespostaDaConsultaDoLote(int CdResposta, string DescResposta, List<Ocorrencia> Ocorrencias, List<RetornoDoEvento> Eventos);

    /// <summary>
    /// Confere o evento antes de assinar: XML do eSocial, com o Id pedido, o tpAmb do
    /// ambiente pedido e do mesmo empregador do lote. Devolve o documento pronto para assinar.
    /// </summary>
    internal static XmlDocument Conferir(EventoParaEnviar e, string raiz, string ambiente = AmbientePadrao)
    {
        var doc = new XmlDocument { PreserveWhitespace = true, XmlResolver = null };
        try
        {
            doc.LoadXml(e.Xml);
        }
        catch (XmlException)
        {
            throw new ErroParaOConnect($"O evento {e.Id} não é um XML válido.");
        }
        var raizDoXml = doc.DocumentElement;
        if (raizDoXml is null || raizDoXml.LocalName != "eSocial") throw new ErroParaOConnect($"O evento {e.Id} não é um evento do eSocial.");
        var evento = raizDoXml.ChildNodes.OfType<XmlElement>().FirstOrDefault();
        if (evento is null || evento.GetAttribute("Id") != e.Id) throw new ErroParaOConnect($"O Id do evento {e.Id} não confere com o XML.");
        if (raizDoXml.GetElementsByTagName("Signature", "http://www.w3.org/2000/09/xmldsig#").Count > 0) throw new ErroParaOConnect($"O evento {e.Id} já veio assinado.");

        var ambientes = doc.GetElementsByTagName("tpAmb").Cast<XmlNode>().Select(n => n.InnerText.Trim()).ToList();
        if (ambientes.Count == 0 || ambientes.Any(a => a != ambiente))
            throw new ErroParaOConnect($"O evento {e.Id} não é do ambiente pedido, {Descricao(ambiente)}: o tpAmb do evento tem de ser igual ao do envio. Nada foi enviado.");

        var ide = evento.ChildNodes.OfType<XmlElement>().FirstOrDefault(n => n.LocalName == "ideEmpregador");
        var nrInsc = ide?.ChildNodes.OfType<XmlElement>().FirstOrDefault(n => n.LocalName == "nrInsc")?.InnerText.Trim() ?? "";
        if (!nrInsc.StartsWith(raiz, StringComparison.Ordinal)) throw new ErroParaOConnect($"O evento {e.Id} é de outro empregador.");
        return doc;
    }

    /// <summary>O lote com os eventos já assinados (exposto para teste).</summary>
    internal static string XmlDoLote(string grupo, string raiz, int tpInscTransmissor, string nrInscTransmissor, IEnumerable<string> eventosAssinados, IEnumerable<string> ids) =>
        $"<eSocial xmlns=\"{NsLote}\"><envioLoteEventos grupo=\"{grupo}\">" +
        $"<ideEmpregador><tpInsc>{ClienteEsocial.TpInsc(raiz)}</tpInsc><nrInsc>{raiz}</nrInsc></ideEmpregador>" +
        $"<ideTransmissor><tpInsc>{tpInscTransmissor}</tpInsc><nrInsc>{nrInscTransmissor}</nrInsc></ideTransmissor>" +
        "<eventos>" + string.Concat(eventosAssinados.Zip(ids, (xml, id) => $"<evento Id=\"{WebUtility.HtmlEncode(id)}\">{xml}</evento>")) + "</eventos>" +
        "</envioLoteEventos></eSocial>";

    internal static string XmlDaConsultaDoLote(string protocolo) =>
        $"<eSocial xmlns=\"{NsConsultaLote}\"><consultaLoteEventos><protocoloEnvio>{WebUtility.HtmlEncode(protocolo)}</protocoloEnvio></consultaLoteEventos></eSocial>";

    /// <summary>Assina os eventos e monta o lote (sem rede; exposto para teste).</summary>
    internal static string MontarLote(X509Certificate2 cert, string cnpj, string grupo, IReadOnlyList<EventoParaEnviar> eventos, string ambiente = AmbientePadrao)
    {
        ambiente = Ambiente(ambiente);
        if (grupo is not ("1" or "2" or "3")) throw new ErroParaOConnect("Grupo do lote inválido (1 = tabelas, 2 = não periódicos, 3 = periódicos).");
        if (eventos.Count == 0) throw new ErroParaOConnect("Nenhum evento para enviar.");
        if (eventos.Count > 50) throw new ErroParaOConnect("O eSocial recebe no máximo 50 eventos por lote.");
        if (eventos.Select(e => e.Id).Distinct().Count() != eventos.Count) throw new ErroParaOConnect("Há evento repetido no lote.");
        var raiz = ClienteEsocial.Raiz(cnpj);
        var transmissor = Certificados.Documento(cert) ?? throw new ErroParaOConnect("Não deu para ler o CNPJ ou o CPF do certificado.");
        var tpInsc = transmissor.Length == 14 ? 1 : transmissor.Length == 11 ? 2 : throw new ErroParaOConnect("O certificado não traz CNPJ nem CPF.");
        var assinados = eventos.Select(e =>
        {
            var doc = Conferir(e, raiz, ambiente);
            AssinaturaXml.Assinar(doc, cert);
            return doc.DocumentElement!.OuterXml;
        }).ToList();
        return XmlDoLote(grupo, raiz, tpInsc, transmissor, assinados, eventos.Select(e => e.Id));
    }

    public static async Task<RespostaDoEnvio> Enviar(X509Certificate2 cert, string cnpj, string grupo, IReadOnlyList<EventoParaEnviar> eventos, string ambiente, CancellationToken ct)
    {
        ambiente = Ambiente(ambiente);
        var lote = MontarLote(cert, cnpj, grupo, eventos, ambiente);
        var corpo = ClienteEsocial.Envelope(NsServicoEnvio, "EnviarLoteEventos", "loteEventos", lote);
        var resposta = await ClienteEsocial.Chamar(cert, ClienteEsocial.Raiz(cnpj), UrlDoEnvio(ambiente),
            $"{NsServicoEnvio}/ServicoEnviarLoteEventos/EnviarLoteEventos", corpo, ct, umPorVez: false);
        return LerEnvio(resposta);
    }

    public static async Task<RespostaDaConsultaDoLote> Consultar(X509Certificate2 cert, string cnpj, string protocolo, string ambiente, CancellationToken ct)
    {
        ambiente = Ambiente(ambiente);
        protocolo = protocolo.Trim();
        if (protocolo.Length is 0 or > 40 || !protocolo.All(c => char.IsAsciiDigit(c) || c == '.'))
            throw new ErroParaOConnect("Protocolo do lote inválido.");
        var corpo = ClienteEsocial.Envelope(NsServicoConsulta, "ConsultarLoteEventos", "consulta", XmlDaConsultaDoLote(protocolo));
        var resposta = await ClienteEsocial.Chamar(cert, ClienteEsocial.Raiz(cnpj), UrlDaConsultaDoLote(ambiente),
            $"{NsServicoConsulta}/ServicoConsultarLoteEventos/ConsultarLoteEventos", corpo, ct, umPorVez: false);
        return LerConsultaDoLote(resposta);
    }

    // ─── Leitura das respostas (por LocalName: os namespaces mudam entre versões) ───

    private static IEnumerable<XmlElement> Filhos(XmlNode? no, string nome) =>
        no?.ChildNodes.OfType<XmlElement>().Where(n => n.LocalName == nome) ?? [];

    private static XmlElement? Filho(XmlNode? no, string nome) => Filhos(no, nome).FirstOrDefault();

    private static string? Texto(XmlNode? no, string nome) => Filho(no, nome)?.InnerText.Trim();

    private static IEnumerable<XmlElement> Descendentes(XmlNode no, string nome) =>
        no is XmlDocument d ? d.GetElementsByTagName("*").OfType<XmlElement>().Where(n => n.LocalName == nome)
        : ((XmlElement)no).GetElementsByTagName("*").OfType<XmlElement>().Where(n => n.LocalName == nome);

    private static List<Ocorrencia> Ocorrencias(XmlNode? no) =>
        Filhos(Filho(no, "ocorrencias"), "ocorrencia")
            .Select(o => new Ocorrencia(Texto(o, "codigo"), Texto(o, "descricao"), Texto(o, "tipo"), Texto(o, "localizacao")))
            .ToList();

    private static int Numero(string? s) => int.TryParse(s, out var n) ? n : 0;

    internal static RespostaDoEnvio LerEnvio(string soap)
    {
        var doc = new XmlDocument { XmlResolver = null };
        doc.LoadXml(soap);
        var retorno = Descendentes(doc, "retornoEnvioLoteEventos").FirstOrDefault()
            ?? throw new ErroParaOConnect("O eSocial respondeu sem o retorno do envio do lote.");
        var status = Filho(retorno, "status");
        var protocolo = Texto(Filho(retorno, "dadosRecepcaoLote"), "protocoloEnvio");
        return new RespostaDoEnvio(Numero(Texto(status, "cdResposta")), Texto(status, "descResposta") ?? "", string.IsNullOrWhiteSpace(protocolo) ? null : protocolo, Ocorrencias(status));
    }

    internal static RespostaDaConsultaDoLote LerConsultaDoLote(string soap)
    {
        var doc = new XmlDocument { XmlResolver = null };
        doc.LoadXml(soap);
        var retorno = Descendentes(doc, "retornoProcessamentoLoteEventos").FirstOrDefault()
            ?? throw new ErroParaOConnect("O eSocial respondeu sem o retorno do processamento do lote.");
        var status = Filho(retorno, "status");
        var eventos = new List<RetornoDoEvento>();
        foreach (var ev in Filhos(Filho(retorno, "retornoEventos"), "evento"))
        {
            // <evento Id><retornoEvento><eSocial><retornoEvento Id><processamento/><recibo/></retornoEvento></eSocial></retornoEvento></evento>
            var interno = Descendentes(ev, "retornoEvento").LastOrDefault();
            var proc = Filho(interno, "processamento");
            var recibo = Texto(Filho(interno, "recibo"), "nrRecibo");
            eventos.Add(new RetornoDoEvento(ev.GetAttribute("Id"), Numero(Texto(proc, "cdResposta")), Texto(proc, "descResposta") ?? "",
                string.IsNullOrWhiteSpace(recibo) ? null : recibo, Ocorrencias(proc),
                // <tot tipo="S5001"><eSocial>…</eSocial></tot>: o totalizador vai inteiro para o Connect ler (funcionalidade-755).
                Descendentes(ev, "tot").Select(t => t.ChildNodes.OfType<XmlElement>().FirstOrDefault()?.OuterXml).OfType<string>().ToList()));
        }
        return new RespostaDaConsultaDoLote(Numero(Texto(status, "cdResposta")), Texto(status, "descResposta") ?? "", Ocorrencias(status), eventos);
    }
}
