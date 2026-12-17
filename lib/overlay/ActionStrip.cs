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


// 悬停圆团时出现在它左侧的小动作条：「说句话」；忙的时候再加「停」。
class ActionStrip : Form
{
    public event Action TalkRequested;
    public event Action StopRequested;

    readonly Font font;
    bool busy;
    int queue;
    int hoverButton; // 0 none, 1 talk, 2 stop

    public ActionStrip(FontFamily family)
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.FromArgb(248, 248, 252);
        DoubleBuffered = true;
        Height = 46;
        Width = 114;
        font = new Font(family, 10.5f, FontStyle.Regular, GraphicsUnit.Point);
        MouseMove += (s, e) => UpdateHover(e.Location);
        MouseLeave += (s, e) => { hoverButton = 0; Invalidate(); };
        MouseClick += (s, e) =>
        {
            if (e.Button != MouseButtons.Left) return;
            if (TalkRect().Contains(e.Location)) { var h = TalkRequested; if (h != null) h(); return; }
            if (busy && StopRect().Contains(e.Location)) { var h = StopRequested; if (h != null) h(); return; }
        };
    }

    protected override bool ShowWithoutActivation { get { return true; } }

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle |= 0x08000000 | 0x80; // WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW
            return cp;
        }
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        try { using (var path = RoundRect(0, 0, Width, Height, 16f)) { Region = new Region(path); } } catch { }
    }

    public void SetBusy(bool isBusy, int q)
    {
        int oldW = Width;
        busy = isBusy;
        queue = q;
        Width = busy ? 190 : 114;
        if (Visible) Left += oldW - Width;
        Invalidate();
    }

    Rectangle TalkRect() { return new Rectangle(10, 8, 94, 30); }
    Rectangle StopRect() { return new Rectangle(10 + 94 + 8, 8, 58, 30); }

    void UpdateHover(Point p)
    {
        int h = 0;
        if (TalkRect().Contains(p)) h = 1;
        else if (busy && StopRect().Contains(p)) h = 2;
        if (h != hoverButton) { hoverButton = h; Cursor = h > 0 ? Cursors.Hand : Cursors.Default; Invalidate(); }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (var path = RoundRect(0.5f, 0.5f, Width - 1f, Height - 1f, 16f))
        using (var pen = new Pen(Color.FromArgb(190, 194, 206), 1f))
            g.DrawPath(pen, path);

        DrawButton(g, TalkRect(), "说句话", hoverButton == 1,
            Color.FromArgb(228, 242, 255), Color.FromArgb(180, 214, 241), Color.FromArgb(26, 52, 74), Color.FromArgb(206, 231, 252));
        if (busy)
            DrawButton(g, StopRect(), "停", hoverButton == 2,
                Color.FromArgb(255, 228, 234), Color.FromArgb(241, 179, 194), Color.FromArgb(166, 49, 72), Color.FromArgb(255, 208, 218));
    }

    void DrawButton(Graphics g, Rectangle r, string text, bool hover, Color bg, Color border, Color ink, Color hoverBg)
    {
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (var path = RoundRect(r.X, r.Y, r.Width, r.Height, 10f))
        using (var b = new SolidBrush(hover ? hoverBg : bg))
        using (var p = new Pen(border, 1f))
        {
            g.FillPath(b, path);
            g.DrawPath(p, path);
        }
        using (var f = new Font(font.FontFamily, 10f, FontStyle.Regular, GraphicsUnit.Point))
        using (var fmt = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
        using (var inkBrush = new SolidBrush(ink))
            g.DrawString(text, f, inkBrush, r, fmt);
    }

    static GraphicsPath RoundRect(float x, float y, float w, float h, float r)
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
