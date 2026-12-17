using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using System.Runtime.InteropServices;


// 全局热键 Ctrl+Alt+Space 唤起的一行输入条：用户主动按下才抢焦点；Enter 发送、Esc 关闭。
class InputBar : Form
{
    readonly TextBox box;
    readonly Font chipFont;
    readonly System.Windows.Forms.Timer chipTimer;
    int hoverChip = -1;
    float hoverSend, hoverClose;
    bool wasActivated;
    bool drawerMode = false;
    bool showInCapture = false;
    public event Action<string> Submitted;
    public event Action Cancelled;
    public event Action Dismissed;

    public InputBar(FontFamily family, float scale = 1f)
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.FromArgb(248, 248, 252);
        Width = 620;
        Height = 50;
        DoubleBuffered = true;
        KeyPreview = true;

        box = new TextBox();
        box.BorderStyle = BorderStyle.None;
        box.BackColor = Color.FromArgb(248, 248, 252);
        box.ForeColor = Color.FromArgb(28, 28, 34);
        box.Font = new Font(family, 11.5f * scale, FontStyle.Regular, GraphicsUnit.Point);
        box.Location = new Point(18, 13);
        box.Width = 432;
        KeyDown += Box_KeyDown;
        Controls.Add(box);

        chipFont = new Font(family, 10f * scale, FontStyle.Regular, GraphicsUnit.Point);
        MouseMove += (s, e) => { int h = ChipAt(e.Location); if (h != hoverChip) { hoverChip = h; Cursor = h >= 0 ? Cursors.Hand : Cursors.Default; } };
        MouseLeave += (s, e) => { hoverChip = -1; Cursor = Cursors.Default; };
        MouseClick += (s, e) =>
        {
            if (e.Button != MouseButtons.Left) return;
            int h = ChipAt(e.Location);
            if (h == 0) Submit(); else if (h == 1) Cancel();
        };
        chipTimer = new System.Windows.Forms.Timer { Interval = 16 };
        chipTimer.Tick += (s, e) =>
        {
            bool changed = false;
            hoverSend = StepHover(hoverSend, hoverChip == 0, ref changed);
            hoverClose = StepHover(hoverClose, hoverChip == 1, ref changed);
            if (changed) Invalidate();
        };
        chipTimer.Start();
    }

    public void SetCaptureVisible(bool show)
    {
        showInCapture = show;
        ApplyCaptureAffinity();
    }

    void ApplyCaptureAffinity()
    {
        if (!IsHandleCreated) return;
        try { Native.SetWindowDisplayAffinity(Handle, showInCapture ? 0u : 0x11u); } catch { }
    }

    public void SetDrawerMode(bool on)
    {
        if (drawerMode == on) return;
        drawerMode = on;
        if (on)
        {
            Width = 388; Height = 38;
            box.Left = 14; box.Top = 8; box.Width = 222;
            box.BackColor = Color.FromArgb(38, 42, 53); box.ForeColor = Color.FromArgb(235, 238, 246);
        }
        else
        {
            Width = 620; Height = 50;
            box.Left = 18; box.Top = 13; box.Width = 432;
            box.BackColor = Color.FromArgb(248, 248, 252); box.ForeColor = Color.FromArgb(28, 28, 34);
        }
        Invalidate();
    }

    static float StepHover(float cur, bool on, ref bool changed)
    {
        float target = on ? 1f : 0f;
        if (Math.Abs(cur - target) < 0.002f) return target;
        changed = true;
        return cur + (target - cur) * 0.22f;
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        ApplyCaptureAffinity();
        try { Native.SendMessage(box.Handle, 0x1501, new IntPtr(1), "和我说点什么…（发送到当前会话）"); } catch { }
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        try
        {
            using (var path = Rounded(0, 0, Width, Height, 16f)) { Region = new Region(path); }
        }
        catch { }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (var path = Rounded(0.5f, 0.5f, Width - 1f, Height - 1f, 16f))
        using (var bg = new LinearGradientBrush(new PointF(0, 0), new PointF(0, Height),
            drawerMode ? Color.FromArgb(42, 46, 58) : Color.FromArgb(252, 254, 255),
            drawerMode ? Color.FromArgb(33, 36, 46) : Color.FromArgb(233, 239, 249)))
            g.FillPath(bg, path);
        using (var path = Rounded(0.5f, 0.5f, Width - 1f, Height - 1f, 16f))
        {
            using (var pen = new Pen(drawerMode ? Color.FromArgb(72, 79, 96) : Color.FromArgb(172, 183, 201), 1.1f)) g.DrawPath(pen, path);
            using (var hl = new Pen(drawerMode ? Color.FromArgb(46, 55, 70) : Color.FromArgb(210, 255, 255, 255), 1.2f))
                g.DrawLine(hl, 18, 1.7f, Width - 18, 1.7f);
        }
        DrawButtonChip(g, SendRect(), "发送", hoverSend, true);
        DrawButtonChip(g, CloseRect(), "关闭", hoverClose, false);
    }

    Rectangle CloseRect() { return new Rectangle(Width - 16 - 62, 11, 62, 28); }
    Rectangle SendRect() { return new Rectangle(Width - 16 - 62 - 8 - 62, 11, 62, 28); }
    int ChipAt(Point p)
    {
        if (SendRect().Contains(p)) return 0;
        if (CloseRect().Contains(p)) return 1;
        return -1;
    }

    void DrawButtonChip(Graphics g, Rectangle r, string text, float hov, bool primary)
    {
        hov = Math.Max(0f, Math.Min(1f, hov));
        float s = 1f + 0.055f * hov;
        float cx = r.X + r.Width / 2f, cy = r.Y + r.Height / 2f;
        var st = g.Save();
        g.TranslateTransform(cx, cy - 1.1f * hov);
        g.ScaleTransform(s, s);
        g.TranslateTransform(-cx, -cy);
        Color fillA, fillB, borderA, borderB, inkA, inkB;
        if (drawerMode)
        {
            fillA = primary ? Color.FromArgb(53, 86, 121) : Color.FromArgb(56, 61, 75);
            fillB = primary ? Color.FromArgb(45, 72, 103) : Color.FromArgb(47, 51, 63);
            borderA = primary ? Color.FromArgb(79, 112, 148) : Color.FromArgb(86, 94, 112);
            borderB = primary ? Color.FromArgb(68, 99, 132) : Color.FromArgb(74, 82, 99);
            inkA = primary ? Color.FromArgb(235, 243, 255) : Color.FromArgb(179, 188, 205);
            inkB = primary ? Color.FromArgb(244, 249, 255) : Color.FromArgb(190, 198, 214);
        }
        else
        {
            fillA = primary ? Color.FromArgb(228, 242, 255) : Color.FromArgb(240, 244, 249);
            fillB = primary ? Color.FromArgb(206, 231, 255) : Color.FromArgb(224, 232, 243);
            borderA = primary ? Color.FromArgb(180, 214, 241) : Color.FromArgb(199, 211, 226);
            borderB = primary ? Color.FromArgb(143, 193, 235) : Color.FromArgb(163, 182, 205);
            inkA = primary ? Color.FromArgb(26, 52, 74) : Color.FromArgb(78, 92, 110);
            inkB = primary ? Color.FromArgb(18, 40, 62) : Color.FromArgb(55, 70, 90);
        }
        using (var pth = Rounded(r.X, r.Y, r.Width, r.Height, 10f))
        {
            using (var bg = new SolidBrush(MixColor(fillA, fillB, hov))) g.FillPath(bg, pth);
            using (var pen = new Pen(MixColor(borderA, borderB, hov), 1f + 0.25f * hov)) g.DrawPath(pen, pth);
        }
        using (var fmt = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
        using (var ink = new SolidBrush(MixColor(inkA, inkB, hov)))
        {
            var ts = g.Save();
            g.TranslateTransform(cx, cy - 1f);
            g.ScaleTransform(1f + 0.06f * hov, 1f + 0.06f * hov);
            g.TranslateTransform(-cx, -cy + 1f);
            g.DrawString(text, chipFont, ink, r, fmt);
            g.Restore(ts);
        }
        g.Restore(st);
    }

    static Color MixColor(Color a, Color b, float t)
    {
        t = Math.Max(0f, Math.Min(1f, t));
        return Color.FromArgb(a.A + (int)((b.A - a.A) * t), a.R + (int)((b.R - a.R) * t), a.G + (int)((b.G - a.G) * t), a.B + (int)((b.B - a.B) * t));
    }

    public void FocusBox() { box.Focus(); box.Select(box.TextLength, 0); }

    protected override void OnActivated(EventArgs e)
    {
        base.OnActivated(e);
        wasActivated = true;
    }

    protected override void OnDeactivate(EventArgs e)
    {
        base.OnDeactivate(e);
        if (!wasActivated || !Visible) return;
        wasActivated = false;
        box.Text = "";
        var h = Dismissed;
        if (h != null) h();
    }

    void Box_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.KeyCode == Keys.Enter)
        {
            e.SuppressKeyPress = true;
            Submit();
        }
        else if (e.KeyCode == Keys.Escape)
        {
            e.SuppressKeyPress = true;
            Cancel();
        }
    }

    void Submit()
    {
        string text = box.Text.Trim();
        if (text.Length == 0) return;
        box.Text = "";
        var h = Submitted;
        if (h != null) h(text);
    }

    void Cancel()
    {
        box.Text = "";
        var h = Cancelled;
        if (h != null) h();
    }

    static GraphicsPath Rounded(float x, float y, float w, float h, float r)
    {
        var p = new GraphicsPath();
        p.AddArc(x, y, r * 2, r * 2, 180, 90);
        p.AddArc(x + w - r * 2, y, r * 2, r * 2, 270, 90);
        p.AddArc(x + w - r * 2, y + h - r * 2, r * 2, r * 2, 0, 90);
        p.AddArc(x, y + h - r * 2, r * 2, r * 2, 90, 90);
        p.CloseFigure();
        return p;
    }
}
