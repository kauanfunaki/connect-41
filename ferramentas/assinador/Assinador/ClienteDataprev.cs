using System.Globalization;
using System.Net;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;

namespace Assinador;

/// <summary>
/// A consulta mensal dos contratos do consignado (Crédito do Trabalhador) pela
/// API da Dataprev (08/12/2026, funcionalidade-1105), pelo manual "Dados de
/// consignações para empregadores" v1.7, 3.1 e 4.1:
/// GET dados-consignacoes-empregador?codigoInscricao=1&amp;numeroInscricao=&amp;competencia=AAAAMM,
/// com o certificado na conexão (mTLS). Sem cadastro, subscrição ou token.
/// Só leitura. Devolve o JSON como veio, para o Connect ler como o arquivo do
/// Emprega Brasil.
/// </summary>
internal static class ClienteDataprev
{
    public const string Producao = "https://papiecotrab.dataprev.gov.br/credito-trabalhador-empregador/v1.0.0/dados-consignacoes-empregador";
    public const string Homologacao = "https://hapidf-mssl.dataprev.gov.br/credito-trabalhador-empregador/v1.0.0/dados-consignacoes-empregador";

    /// <summary>Os códigos de retorno do manual (4.1), na língua de quem usa a folha.</summary>
    private static readonly Dictionary<string, string> Codigos = new(StringComparer.OrdinalIgnoreCase)
    {
        ["CT"] = "A competência é inválida ou ainda não foi fechada pela Dataprev (os dados saem entre os dias 21 e 25).",
        ["LF"] = "A Dataprev não tem contratos para descontar nesta competência.",
        ["PR"] = "O certificado usado não tem procuração do empregador no e-CAC (códigos 00137, 00142 ou 88888).",
        ["SJ"] = "O CNPJ informado tem o dígito verificador inválido.",
        ["SP"] = "O CNPJ informado não é um CNPJ válido.",
        ["OZ"] = "O serviço da Dataprev está suspenso. Tente mais tarde.",
    };

    public sealed record Resposta(bool SemContratos, string Json);

    /// <summary>"2026-12" ou "202612" → "202612".</summary>
    public static string Competencia(string competencia)
    {
        var d = Certificados.Digitos(competencia ?? "");
        if (d.Length != 6 || !int.TryParse(d[4..], out var mes) || mes is < 1 or > 12)
            throw new ErroParaOConnect("Competência inválida: use o mês e o ano.");
        return d;
    }

    /// <summary>O endereço da consulta (exposto para teste). Só CNPJ: o manual não atende empregador pessoa física.</summary>
    internal static string Endereco(string cnpj, string competencia, bool homologacao)
    {
        var doc = Certificados.Digitos(cnpj ?? "");
        if (doc.Length != 14) throw new ErroParaOConnect("A consulta da Dataprev é só para empregador com CNPJ.");
        var basico = homologacao ? Homologacao : Producao;
        return $"{basico}?codigoInscricao=1&numeroInscricao={doc[..8]}&competencia={Competencia(competencia)}";
    }

    /// <summary>
    /// A mensagem de um 412 da Dataprev. O manual dá o código e a descrição, mas
    /// não o nome dos campos: procura o código conhecido em qualquer texto do JSON.
    /// </summary>
    internal static (string? Codigo, string Mensagem) LerFalha(string corpo)
    {
        var textos = new List<string>();
        try
        {
            using var doc = JsonDocument.Parse(corpo);
            Juntar(doc.RootElement, textos);
        }
        catch (JsonException)
        {
            if (!string.IsNullOrWhiteSpace(corpo)) textos.Add(corpo.Trim());
        }
        foreach (var t in textos)
        {
            var codigo = t.Trim();
            if (Codigos.ContainsKey(codigo)) return (codigo.ToUpperInvariant(), Codigos[codigo]);
        }
        var descricao = textos.Where(t => t.Trim().Length > 3).FirstOrDefault();
        return (null, descricao is null ? "A Dataprev recusou a consulta." : $"A Dataprev recusou a consulta: {descricao}");
    }

    private static void Juntar(JsonElement e, List<string> textos)
    {
        switch (e.ValueKind)
        {
            case JsonValueKind.Object:
                foreach (var p in e.EnumerateObject()) Juntar(p.Value, textos);
                break;
            case JsonValueKind.Array:
                foreach (var i in e.EnumerateArray()) Juntar(i, textos);
                break;
            case JsonValueKind.String:
                textos.Add(e.GetString() ?? "");
                break;
        }
    }

    public static async Task<Resposta> ConsultarConsignacoes(X509Certificate2 cert, string cnpj, string competencia, bool homologacao, CancellationToken ct)
    {
        var url = Endereco(cnpj, competencia, homologacao);
        try
        {
            using var handler = new HttpClientHandler { ClientCertificateOptions = ClientCertificateOption.Manual, SslProtocols = System.Security.Authentication.SslProtocols.Tls12 | System.Security.Authentication.SslProtocols.Tls13 };
            handler.ClientCertificates.Add(cert);
            using var http = new HttpClient(handler) { Timeout = TimeSpan.FromMinutes(2) };
            using var pedido = new HttpRequestMessage(HttpMethod.Get, url);
            pedido.Headers.Accept.ParseAdd("application/json");
            using var resposta = await http.SendAsync(pedido, ct);
            var texto = await resposta.Content.ReadAsStringAsync(ct);
            if (resposta.IsSuccessStatusCode) return new Resposta(false, texto);
            if ((int)resposta.StatusCode == 412)
            {
                var (codigo, mensagem) = LerFalha(texto);
                if (codigo == "LF") return new Resposta(true, "[]");
                throw new ErroParaOConnect(mensagem);
            }
            throw new ErroParaOConnect(resposta.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.Unauthorized
                ? "A Dataprev recusou o certificado. Use o e-CNPJ da empresa ou um certificado com procuração dela no e-CAC."
                : $"A Dataprev respondeu com erro ({((int)resposta.StatusCode).ToString(CultureInfo.InvariantCulture)}).");
        }
        catch (HttpRequestException e)
        {
            throw new ErroParaOConnect($"Não deu para falar com a Dataprev ({e.Message}). Confira a internet e se o certificado está ligado.");
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new ErroParaOConnect("A Dataprev demorou demais para responder. Tente de novo mais tarde.");
        }
    }
}
