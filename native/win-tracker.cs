using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

class WinTracker
{
    private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
    private const int DWMWA_CLOAKED = 14;
    private const int GWL_EXSTYLE = -20;
    private const long WS_EX_TOOLWINDOW = 0x00000080L;
    private static readonly IntPtr DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = new IntPtr(-4);

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")]
    private static extern int GetWindowLong32(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
    private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

    private static long GetWindowExStyle(IntPtr hWnd)
    {
        return IntPtr.Size == 8
            ? GetWindowLongPtr64(hWnd, GWL_EXSTYLE).ToInt64()
            : (long)GetWindowLong32(hWnd, GWL_EXSTYLE);
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    [DllImport("user32.dll")]
    private static extern IntPtr SetProcessDpiAwarenessContext(IntPtr dpiContext);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();

    private static bool IsProcessAlive(int pid)
    {
        if (pid <= 0) return true;
        try
        {
            using (var p = Process.GetProcessById(pid))
            {
                return !p.HasExited;
            }
        }
        catch
        {
            return false;
        }
    }

    static void Main(string[] args)
    {
        try
        {
            SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        }
        catch
        {
            try { SetProcessDPIAware(); } catch { }
        }

        string targetProcRaw = args.Length > 0 ? args[0] : "Antigravity";
        string[] targetProcs = targetProcRaw.Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries);
        if (targetProcs.Length == 0) targetProcs = new[] { "Antigravity" };
        int selfPid = -1;
        if (args.Length > 1) int.TryParse(args[1], out selfPid);

        string lastLine = "";
        var targetPids = new HashSet<uint>();
        var clock = Stopwatch.StartNew();
        long lastProcScanTick = -10000;

        while (true)
        {
            try
            {
                long nowTick = clock.ElapsedMilliseconds;
                // Refresh process list & check host liveness every 1000ms instead of every 60ms
                if (nowTick - lastProcScanTick >= 1000)
                {
                    lastProcScanTick = nowTick;
                    if (selfPid > 0 && !IsProcessAlive(selfPid))
                    {
                        return; // Host Electron process exited; terminate cleanly to prevent orphans
                    }
                    targetPids.Clear();
                    foreach (var procName in targetProcs)
                    {
                        string trimmed = procName.Trim();
                        if (trimmed.Length == 0) continue;
                        foreach (var p in Process.GetProcessesByName(trimmed))
                        {
                            targetPids.Add((uint)p.Id);
                            p.Dispose();
                        }
                    }
                }

                bool processAlive = targetPids.Count > 0;
                IntPtr fgHwnd = GetForegroundWindow();
                uint fgPid = 0;
                if (fgHwnd != IntPtr.Zero)
                {
                    GetWindowThreadProcessId(fgHwnd, out fgPid);
                }

                IntPtr bestHwnd = IntPtr.Zero;
                RECT bestRect = new RECT();
                bool bestMinimized = false;
                bool fgIsTarget = targetPids.Contains(fgPid);
                bool fgIsSelf = (selfPid > 0 && fgPid == (uint)selfPid);

                if (processAlive)
                {
                    EnumWindows((hWnd, lParam) =>
                    {
                        if (!IsWindowVisible(hWnd)) return true;
                        uint pid;
                        GetWindowThreadProcessId(hWnd, out pid);
                        if (!targetPids.Contains(pid)) return true;

                        // Skip tool windows and cloaked windows (other virtual desktops / suspended UWP)
                        long exStyle = GetWindowExStyle(hWnd);
                        if ((exStyle & WS_EX_TOOLWINDOW) != 0) return true;
                        int cloaked = 0;
                        if (DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out cloaked, sizeof(int)) == 0 && cloaked != 0)
                        {
                            return true;
                        }

                        bool iconic = IsIconic(hWnd);
                        RECT r;
                        if (DwmGetWindowAttribute(hWnd, DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(RECT))) != 0)
                        {
                            if (!GetWindowRect(hWnd, out r)) return true;
                        }

                        int w = r.Right - r.Left;
                        int h = r.Bottom - r.Top;
                        if (!iconic && (w < 260 || h < 180)) return true;

                        // Prefer foreground window first, then any non-minimized window over a minimized one
                        if (bestHwnd == IntPtr.Zero || hWnd == fgHwnd || (bestMinimized && !iconic))
                        {
                            bestHwnd = hWnd;
                            bestRect = r;
                            bestMinimized = iconic;
                            if (hWnd == fgHwnd) return false;
                        }
                        return true;
                    }, IntPtr.Zero);
                }

                string line;
                if (bestHwnd == IntPtr.Zero)
                {
                    line = string.Format("{{\"processAlive\":{0},\"found\":false}}", processAlive ? "true" : "false");
                }
                else
                {
                    line = string.Format(
                        "{{\"processAlive\":true,\"found\":true,\"minimized\":{0},\"active\":{1},\"left\":{2},\"top\":{3},\"right\":{4},\"bottom\":{5}}}",
                        bestMinimized ? "true" : "false",
                        (fgIsTarget || fgIsSelf) ? "true" : "false",
                        bestRect.Left,
                        bestRect.Top,
                        bestRect.Right,
                        bestRect.Bottom
                    );
                }

                if (line != lastLine)
                {
                    Console.WriteLine(line);
                    Console.Out.Flush();
                    lastLine = line;
                }
            }
            catch
            {
                // Ignore transient Win32 errors
            }

            Thread.Sleep(targetPids.Count > 0 ? 80 : 500);
        }
    }
}
