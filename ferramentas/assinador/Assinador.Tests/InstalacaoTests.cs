using Xunit;

namespace Assinador.Tests;

/// <summary>Instalar e ativar sozinho (FUN-1353): as partes sem registro nem processo.</summary>
public class InstalacaoTests
{
    [Fact]
    public void Sem_appsettings_valem_as_origens_do_connect_e_o_arquivo_so_acrescenta()
    {
        Assert.Equal(Instalacao.OrigensPadrao, Instalacao.Origens(null));
        Assert.Contains("http://localhost:3100", Instalacao.Origens(null));
        var comArquivo = Instalacao.Origens(["https://APP.useconnect.com.br/", "https://novo.useconnect.com.br"]);
        Assert.Equal(Instalacao.OrigensPadrao.Length + 1, comArquivo.Length);
        Assert.Contains("https://novo.useconnect.com.br", comArquivo);
        Assert.Equal(47141, Instalacao.PortaPadrao);
    }

    [Fact]
    public void Instala_so_quando_roda_fora_da_pasta_do_programa()
    {
        var pasta = Instalacao.PastaInstalada;
        Assert.EndsWith(Path.Combine("Programs", "AssinadorDoConnect"), pasta);
        Assert.False(Instalacao.PrecisaInstalar(Path.Combine(pasta, Instalacao.NomeDoExe), pasta));
        Assert.False(Instalacao.PrecisaInstalar(Path.Combine(pasta.ToUpperInvariant(), Instalacao.NomeDoExe), pasta + Path.DirectorySeparatorChar));
        Assert.True(Instalacao.PrecisaInstalar(@"C:\Users\x\Downloads\AssinadorDoConnect.exe", pasta));
    }
}
