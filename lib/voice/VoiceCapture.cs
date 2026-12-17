// screen-act 语音底层（v0.23）
// 只用 Windows 自带的 winmm：录 16k 单声道 16bit PCM WAV，并在说完静音后自动停。
// 播放用 System.Media.SoundPlayer；进程被 kill 即停止播放。
using System;
using System.IO;
using System.Media;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

static class VoiceCapture
{
    const int WHDR_DONE = 1;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    struct WAVEFORMATEX
    {
        public ushort wFormatTag;
        public ushort nChannels;
        public uint nSamplesPerSec;
        public uint nAvgBytesPerSec;
        public ushort nBlockAlign;
        public ushort wBitsPerSample;
        public ushort cbSize;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct WAVEHDR
    {
        public IntPtr lpData;
        public uint dwBufferLength;
        public uint dwBytesRecorded;
        public IntPtr dwUser;
        public uint dwFlags;
        public uint dwLoops;
        public IntPtr lpNext;
        public IntPtr reserved;
    }

    [DllImport("winmm.dll")] static extern uint waveInGetNumDevs();
    [DllImport("winmm.dll")] static extern int waveInOpen(out IntPtr hwi, uint device, ref WAVEFORMATEX wfx, IntPtr callback, IntPtr instance, uint flags);
    [DllImport("winmm.dll")] static extern int waveInPrepareHeader(IntPtr hwi, IntPtr pwh, uint cbwh);
    [DllImport("winmm.dll")] static extern int waveInUnprepareHeader(IntPtr hwi, IntPtr pwh, uint cbwh);
    [DllImport("winmm.dll")] static extern int waveInAddBuffer(IntPtr hwi, IntPtr pwh, uint cbwh);
    [DllImport("winmm.dll")] static extern int waveInStart(IntPtr hwi);
    [DllImport("winmm.dll")] static extern int waveInStop(IntPtr hwi);
    [DllImport("winmm.dll")] static extern int waveInReset(IntPtr hwi);
    [DllImport("winmm.dll")] static extern int waveInClose(IntPtr hwi);

    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length < 2) { Console.Error.WriteLine("usage: record <out.wav> [maxSeconds] [threshold] | play <in.wav>"); return 1; }
        try
        {
            if (args[0] == "play") return Play(args[1]);
            if (args[0] == "record")
            {
                int max = args.Length > 2 ? int.Parse(args[2]) : 15;
                int th = args.Length > 3 ? int.Parse(args[3]) : 400;
                return Record(args[1], max, th);
            }
            Console.Error.WriteLine("unknown command: " + args[0]);
            return 1;
        }
        catch (Exception e)
        {
            Console.Error.WriteLine(e.Message);
            return 1;
        }
    }

    static int Play(string wav)
    {
        using (var p = new SoundPlayer(wav))
        {
            p.Load();
            p.PlaySync();
        }
        return 0;
    }

    static void PutAscii(FileStream fs, string s)
    {
        fs.Write(Encoding.ASCII.GetBytes(s), 0, s.Length);
    }

    static void WriteWav(string path, byte[] pcm, int length, int rate, int channels, int bits)
    {
        int blockAlign = channels * bits / 8;
        using (var fs = new FileStream(path, FileMode.Create, FileAccess.Write))
        using (var bw = new BinaryWriter(fs, Encoding.ASCII))
        {
            PutAscii(fs, "RIFF");
            bw.Write((uint)(36 + length));
            PutAscii(fs, "WAVE");
            PutAscii(fs, "fmt ");
            bw.Write((uint)16);
            bw.Write((ushort)1);
            bw.Write((ushort)channels);
            bw.Write((uint)rate);
            bw.Write((uint)(rate * blockAlign));
            bw.Write((ushort)blockAlign);
            bw.Write((ushort)bits);
            PutAscii(fs, "data");
            bw.Write((uint)length);
            bw.Write(pcm, 0, length);
            bw.Flush();
        }
    }

    static int Record(string path, int maxSeconds, int threshold)
    {
        if (waveInGetNumDevs() == 0) { Console.Error.WriteLine("no-mic-device"); return 3; }
        int rate = 16000;
        int maxSamples = rate * Math.Max(1, Math.Min(60, maxSeconds));
        byte[] data = new byte[maxSamples * 2];
        var pin = GCHandle.Alloc(data, GCHandleType.Pinned);
        IntPtr hwi = IntPtr.Zero, hdrPtr = IntPtr.Zero;
        bool prepared = false, opened = false;
        int finalBytes = 0; bool speech = false; int elapsed = 0;
        try
        {
            var wfx = new WAVEFORMATEX
            {
                wFormatTag = 1, nChannels = 1, nSamplesPerSec = (uint)rate,
                nAvgBytesPerSec = (uint)(rate * 2), nBlockAlign = 2, wBitsPerSample = 16, cbSize = 0
            };
            int r = waveInOpen(out hwi, 0xFFFFFFFF, ref wfx, IntPtr.Zero, IntPtr.Zero, 0);
            if (r != 0) { Console.Error.WriteLine("waveInOpen-failed " + r); return 4; }
            opened = true;
            int hdrSize = Marshal.SizeOf(typeof(WAVEHDR));
            hdrPtr = Marshal.AllocHGlobal(hdrSize);
            var hdr = new WAVEHDR { lpData = pin.AddrOfPinnedObject(), dwBufferLength = (uint)data.Length };
            Marshal.StructureToPtr(hdr, hdrPtr, false);
            r = waveInPrepareHeader(hwi, hdrPtr, (uint)hdrSize);
            if (r != 0) { Console.Error.WriteLine("waveInPrepareHeader-failed " + r); return 5; }
            prepared = true;
            r = waveInAddBuffer(hwi, hdrPtr, (uint)hdrSize);
            if (r != 0) { Console.Error.WriteLine("waveInAddBuffer-failed " + r); return 6; }
            r = waveInStart(hwi);
            if (r != 0) { Console.Error.WriteLine("waveInStart-failed " + r); return 7; }

            int last = 0, silentMs = 0, loudMs = 0, maxRms = 0;
            // 先取前 200ms 当底噪：电脑的麦克风增益/风扇噪声可能远高于 350，固定阈值会一直判成"在说话"。
            int noiseSum = 0, noiseChunks = 0, speechPeak = 0, speechThreshold = threshold;
            bool calibrated = false;
            var sw = System.Diagnostics.Stopwatch.StartNew();
            while (true)
            {
                Thread.Sleep(50);
                var cur = (WAVEHDR)Marshal.PtrToStructure(hdrPtr, typeof(WAVEHDR));
                int bytes = (int)cur.dwBytesRecorded;
                if (bytes > data.Length) bytes = data.Length;
                if (bytes > last + 64)
                {
                    double sum = 0; int n = 0;
                    for (int i = last; i + 1 < bytes; i += 2)
                    {
                        short s = (short)(data[i] | (data[i + 1] << 8));
                        sum += (double)s * s; n++;
                    }
                    int rms = n > 0 ? (int)Math.Sqrt(sum / n) : 0;
                    if (rms > maxRms) maxRms = rms;
                    if (!calibrated)
                    {
                        noiseSum += rms; noiseChunks++;
                        if (sw.ElapsedMilliseconds >= 200)
                        {
                            int noiseAvg = noiseChunks > 0 ? noiseSum / noiseChunks : rms;
                            speechThreshold = Math.Max(threshold, (int)(noiseAvg * 1.6));
                            calibrated = true;
                        }
                    }
                    else
                    {
                        if (rms > speechPeak) speechPeak = rms;
                        // 说完后只要低于"底噪阈值"或"峰值的一半"之一，就开始按静音计时。
                        int silenceCut = Math.Max(speechThreshold, (int)(speechPeak * 0.5));
                        if (rms >= speechThreshold) { speech = true; silentMs = 0; loudMs += 50; }
                        else if (speech)
                        {
                            if (rms < silenceCut) silentMs += 50;
                            else { silentMs = 0; loudMs += 50; }
                        }
                    }
                    last = bytes;
                }
                elapsed = (int)sw.ElapsedMilliseconds;
                if ((cur.dwFlags & WHDR_DONE) != 0) break;
                // 说完后静音 600ms 就收——比原来的 900ms 快 0.3 秒，仍留得住句中的短停。
                if (speech && silentMs >= 600 && loudMs >= 150) break;
                if (!speech && elapsed >= Math.Min(5000, maxSeconds * 1000)) break;
            }
            waveInStop(hwi);
            waveInReset(hwi);
            Thread.Sleep(30);
            var after = (WAVEHDR)Marshal.PtrToStructure(hdrPtr, typeof(WAVEHDR));
            finalBytes = Math.Max(last, (int)after.dwBytesRecorded);
            if (finalBytes > data.Length) finalBytes = data.Length;
            finalBytes -= finalBytes % 2;
            waveInUnprepareHeader(hwi, hdrPtr, (uint)hdrSize);
            prepared = false;
            if (finalBytes < 640) { Console.Error.WriteLine("too-short " + finalBytes + " rms=" + maxRms); return 8; }
            WriteWav(path, data, finalBytes, rate, 1, 16);
            Console.WriteLine("OK " + finalBytes + " speech=" + (speech ? "1" : "0") + " rms=" + maxRms + " thr=" + speechThreshold + " peak=" + speechPeak + " ms=" + elapsed);
            return 0;
        }
        finally
        {
            if (opened)
            {
                try { if (prepared) waveInUnprepareHeader(hwi, hdrPtr, (uint)Marshal.SizeOf(typeof(WAVEHDR))); } catch { }
                try { waveInClose(hwi); } catch { }
            }
            if (hdrPtr != IntPtr.Zero) Marshal.FreeHGlobal(hdrPtr);
            pin.Free();
        }
    }
}
