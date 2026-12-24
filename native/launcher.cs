using System;
using System.Diagnostics;
using System.IO;

class NekoLauncher
{
    static string ResolveElectronExe(string baseDir)
    {
        string envExe = Environment.GetEnvironmentVariable("AGY_ELECTRON_EXE");
        if (!string.IsNullOrEmpty(envExe) && File.Exists(envExe))
        {
            return envExe;
        }

        string localExe = Path.Combine(baseDir, "node_modules", "electron", "dist", "electron.exe");
        if (File.Exists(localExe))
        {
            return localExe;
        }

        string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        if (!string.IsNullOrEmpty(localAppData))
        {
            string sharedExe = Path.Combine(localAppData, "agy-electron-runtime", "dist", "electron.exe");
            if (File.Exists(sharedExe))
            {
                return sharedExe;
            }
        }

        return null;
    }

    static void Main()
    {
        string baseDir = AppDomain.CurrentDomain.BaseDirectory;
        string electronExe = ResolveElectronExe(baseDir);
        if (string.IsNullOrEmpty(electronExe))
        {
            return;
        }

        var psi = new ProcessStartInfo
        {
            FileName = electronExe,
            Arguments = "\"" + baseDir.TrimEnd('\\') + "\"",
            WorkingDirectory = baseDir,
            UseShellExecute = false,
            CreateNoWindow = true,
            WindowStyle = ProcessWindowStyle.Hidden
        };
        Process.Start(psi);
    }
}
