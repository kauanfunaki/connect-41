using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Win32;

namespace Assinador;

/// <summary>
/// Instalar e ativar sozinho (15/12/2026, FUN-1353). A pessoa do DP baixa o
/// AssinadorDoConnect.exe pelo Connect e dá dois cliques:
/// - fora de %LOCALAPPDATA%\Programs\AssinadorDoConnect, ele fecha o Assinador
///   que estiver aberto, se copia para lá (com o appsettings.json, se houver ao
///   lado), grava a abertura com o Windows em HKCU\...\Run (sem administrador),
///   abre a cópia instalada, avisa que está ativo e fecha;
/// - já instalado, se outro Assinador da mesma versão está aberto, só avisa; de
///   outra versão, pede para ele fechar e assume a porta;
/// - `--remover` tira a entrada do Run, fecha o Assinador e apaga a pasta.
/// Rodando por `dotnet run` (o processo não é o AssinadorDoConnect.exe) ou com
/// `--sem-instalar`, nada disso acontece.
/// </summary>
internal static class Instalacao
{
    public const string NomeDoExe = "AssinadorDoConnect.exe";
    public const string NomeNoRun = "AssinadorDoConnect";
    private const string ChaveRun = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string Titulo = "Assinador do Connect";

    /// <summary>Valem sem o appsettings.json; o arquivo só acrescenta origens.</summary>
    public static readonly string[] OrigensPadrao =
    [
        "https://app.useconnect.com.br",
        "https://dp.useconnect.com.br",
        "https://tech.useconnect.com.br",
        "http://localhost:3100",
    ];

    public const int PortaPadrao = 47141;

    /// <summary>As origens padrão mais as do arquivo, sem repetir (barra final e maiúsculas não contam).</summary>
    internal static string[] Origens(IEnumerable<string>? doArquivo) =>
        OrigensPadrao.Concat(doArquivo ?? [])
            .Select(o => o.Trim().TrimEnd('/'))
            .Where(o => o.Length > 0)
            .DistinctBy(o => o.ToLowerInvariant())
            .ToArray();

    public static string PastaInstalada =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "AssinadorDoConnect");

    /// <summary>O exe está rodando fora da pasta de instalação.</summary>
    internal static bool PrecisaInstalar(string exe, string pasta) =>
        !string.Equals(
            Path.GetFullPath(Path.GetDirectoryName(exe) ?? "").TrimEnd(Path.DirectorySeparatorChar),
            Path.GetFullPath(pasta).TrimEnd(Path.DirectorySeparatorChar),
            StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// Roda antes do servidor. Devolve o código de saída quando o programa deve
    /// fechar (instalou, removeu ou já havia um aberto); null para seguir e atender.
    /// </summary>
    public static int? Preparar(string[] args, string versao, int porta)
    {
        if (args.Contains("--remover", StringComparer.OrdinalIgnoreCase)) return Remover(porta);

        var exe = Environment.ProcessPath;
        if (exe is null || args.Contains("--sem-instalar", StringComparer.OrdinalIgnoreCase)
            || !string.Equals(Path.GetFileName(exe), NomeDoExe, StringComparison.OrdinalIgnoreCase))
            return null;

        if (PrecisaInstalar(exe, PastaInstalada)) return Instalar(exe, versao, porta);

        var aberta = VersaoAberta(porta);
        if (aberta == versao)
        {
            Avisar($"O Assinador do Connect {versao} já está ativo neste computador.", erro: false);
            return 0;
        }
        if (aberta is not null) Encerrar(porta);
        return null;
    }

    private static int Instalar(string exe, string versao, int porta)
    {
        try
        {
            Encerrar(porta);
            Directory.CreateDirectory(PastaInstalada);
            var destino = Path.Combine(PastaInstalada, NomeDoExe);
            Copiar(exe, destino);
            var config = Path.Combine(Path.GetDirectoryName(exe)!, "appsettings.json");
            if (File.Exists(config)) Copiar(config, Path.Combine(PastaInstalada, "appsettings.json"));

            using (var run = Registry.CurrentUser.CreateSubKey(ChaveRun))
                run.SetValue(NomeNoRun, $"\"{destino}\"");

            Process.Start(new ProcessStartInfo(destino) { UseShellExecute = true, WorkingDirectory = PastaInstalada });

            // Espera a cópia instalada responder, para o aviso dizer a verdade.
            for (var i = 0; i < 40 && VersaoAberta(porta) is null; i++) Thread.Sleep(250);
            if (VersaoAberta(porta) is null)
            {
                Avisar("O Assinador do Connect foi instalado, mas não respondeu. Feche e abra o computador ou avise a Tech.", erro: true);
                return 1;
            }
            Avisar($"O Assinador do Connect {versao} está instalado e ativo.\n\nEle abre sozinho quando o Windows liga. Pode voltar ao Connect.", erro: false);
            return 0;
        }
        catch (Exception e)
        {
            Avisar($"Não deu para instalar o Assinador do Connect: {e.Message}", erro: true);
            return 1;
        }
    }

    private static int Remover(int porta)
    {
        try
        {
            using (var run = Registry.CurrentUser.OpenSubKey(ChaveRun, writable: true))
                run?.DeleteValue(NomeNoRun, throwOnMissingValue: false);
            Encerrar(porta);
            var exe = Environment.ProcessPath;
            if (Directory.Exists(PastaInstalada))
            {
                if (exe is not null && !PrecisaInstalar(exe, PastaInstalada))
                {
                    // Rodando de dentro da pasta: o próprio exe só some depois de fechar.
                    Process.Start(new ProcessStartInfo("cmd.exe", $"/c ping -n 3 127.0.0.1 >nul & rmdir /s /q \"{PastaInstalada}\"")
                    {
                        CreateNoWindow = true,
                        UseShellExecute = false,
                    });
                }
                else
                {
                    Directory.Delete(PastaInstalada, recursive: true);
                }
            }
            Avisar("O Assinador do Connect foi removido deste computador.", erro: false);
            return 0;
        }
        catch (Exception e)
        {
            Avisar($"Não deu para remover o Assinador do Connect: {e.Message}", erro: true);
            return 1;
        }
    }

    /// <summary>A versão do Assinador que atende na porta, ou null se nenhum atende.</summary>
    internal static string? VersaoAberta(int porta)
    {
        try
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(2) };
            var json = http.GetStringAsync($"http://127.0.0.1:{porta}/status").GetAwaiter().GetResult();
            using var doc = JsonDocument.Parse(json);
            return doc.RootElement.TryGetProperty("versao", out var v) ? v.GetString() ?? "?" : "?";
        }
        catch
        {
            return null;
        }
    }

    /// <summary>
    /// Fecha o Assinador aberto: pede pelo POST /encerrar (versões novas) e, se
    /// não adiantar, encerra os processos AssinadorDoConnect (versões antigas).
    /// </summary>
    private static void Encerrar(int porta)
    {
        if (VersaoAberta(porta) is not null)
        {
            try
            {
                using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(2) };
                http.PostAsync($"http://127.0.0.1:{porta}/encerrar", null).GetAwaiter().GetResult();
            }
            catch
            {
                // Versão antiga sem /encerrar: cai no fim do processo, abaixo.
            }
            for (var i = 0; i < 20 && VersaoAberta(porta) is not null; i++) Thread.Sleep(250);
        }

        var eu = Environment.ProcessId;
        foreach (var p in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(NomeDoExe)))
        {
            using (p)
            {
                if (p.Id == eu) continue;
                try
                {
                    p.Kill();
                    p.WaitForExit(5000);
                }
                catch
                {
                    // De outro usuário ou já fechado.
                }
            }
        }
    }

    private static void Copiar(string origem, string destino)
    {
        if (string.Equals(Path.GetFullPath(origem), Path.GetFullPath(destino), StringComparison.OrdinalIgnoreCase)) return;
        // O exe antigo pode demorar a soltar o arquivo depois de fechar.
        for (var tentativa = 1; ; tentativa++)
        {
            try
            {
                File.Copy(origem, destino, overwrite: true);
                return;
            }
            catch (IOException) when (tentativa < 20)
            {
                Thread.Sleep(250);
            }
        }
    }

    private const uint MB_ICONINFORMATION = 0x40;
    private const uint MB_ICONERROR = 0x10;
    private const uint MB_SETFOREGROUND = 0x10000;
    private const uint MB_TOPMOST = 0x40000;

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int MessageBoxW(IntPtr janela, string texto, string titulo, uint tipo);

    private static void Avisar(string texto, bool erro)
    {
        Console.WriteLine(texto);
        try
        {
            MessageBoxW(IntPtr.Zero, texto, Titulo, (erro ? MB_ICONERROR : MB_ICONINFORMATION) | MB_SETFOREGROUND | MB_TOPMOST);
        }
        catch
        {
            // Sem área de trabalho (serviço, teste): fica só a linha no console.
        }
    }
}
