// Windows PowerShell loads this source with Add-Type. The helper only draws
// and reports pointer coordinates. It cannot import files or edit sequences.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Threading;
using System.Diagnostics;

public static class TimelineOverlay {
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr handle, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr value);
    static bool Down(int key) { return GetAsyncKeyState(key)<0; }
    static bool Premiere() {
        uint id; GetWindowThreadProcessId(GetForegroundWindow(),out id);
        using(Process p=Process.GetProcessById((int)id)) {
            return p.ProcessName.IndexOf("Premiere",StringComparison.OrdinalIgnoreCase)>=0 || p.ProcessName=="CEPHtmlEngine";
        }
    }
    sealed class Surface : Form {
        public Surface() {
            FormBorderStyle=FormBorderStyle.None; ShowInTaskbar=false;
            TopMost=true; AutoScaleMode=AutoScaleMode.None; DoubleBuffered=true;
            ForeColor=Color.White; Font=new Font("Segoe UI",9,FontStyle.Bold);
        }
        protected override void WndProc(ref Message m) {
            if(m.Msg==0x21){m.Result=new IntPtr(3);return;}
            base.WndProc(ref m);
        }
        protected override bool ShowWithoutActivation { get {return true;} }
        protected override CreateParams CreateParams {
            get { var p=base.CreateParams; p.ExStyle|=0x08000080;
                  p.ExStyle|=0x80020; return p; }
        }
        protected override void OnPaint(PaintEventArgs e) {
            base.OnPaint(e);
            {
                e.Graphics.DrawRectangle(Pens.White,0,0,Width-1,Height-1);
                TextRenderer.DrawText(e.Graphics,Text,Font,ClientRectangle,ForeColor,
                    TextFormatFlags.VerticalCenter|TextFormatFlags.HorizontalCenter|TextFormatFlags.SingleLine);
            }
        }
        public void Draw(Rectangle bounds,Color color,string title) {
            Bounds=bounds; BackColor=color; Text=title; if(!Visible)Show(); Invalidate();
        }
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Box { public int Left,Top,Right,Bottom; }
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out Box rect);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
    static Surface tip,bar;
    static readonly Queue<string> messages=new Queue<string>();
    static int mode,deadline;
    static Point previous,origin;
    static Rectangle area,check;
    static Bitmap sample;
    static string token;
    static void Send(string line) { Console.WriteLine(line);Console.Out.Flush(); }
    static void HideAll(){
        tip.Hide();bar.Hide();mode=0;check=Rectangle.Empty;
        if(sample!=null){sample.Dispose();sample=null;}
    }
    static void Abort(string reason){HideAll();Send(token+" cancel "+reason);}
    static void Caption(Point p,string text,Color bg) {
        var screen=Screen.FromPoint(p).Bounds;int w=Math.Min(screen.Width,440);
        int x=Math.Max(screen.Left,Math.Min(p.X+12,screen.Right-w));
        tip.Draw(new Rectangle(x,p.Y-screen.Top>55?p.Y-50:p.Y+30,w,26),bg,text);
    }
    static Bitmap Grab(Rectangle r){
        var b=new Bitmap(r.Width,r.Height,System.Drawing.Imaging.PixelFormat.Format32bppArgb);
        using(Graphics g=Graphics.FromImage(b))g.CopyFromScreen(r.Location,Point.Empty,b.Size);
        return b;
    }
    // One local, reduced colour sample per genuine drag. Never written to disk.
    static void Locate(){
        IntPtr handle=GetForegroundWindow();
        Box b;
        if(!GetWindowRect(handle,out b)){Abort("view");return;}
        area=Rectangle.Intersect(Screen.FromPoint(Cursor.Position).Bounds,Rectangle.FromLTRB(b.Left,b.Top,b.Right,b.Bottom));
        if(area.Width<400 || area.Height<120 || area.Width*area.Height>18000000){Abort("view");return;}
        sample=Grab(area);
        var bmp=sample.LockBits(new Rectangle(0,0,area.Width,area.Height),System.Drawing.Imaging.ImageLockMode.ReadOnly,sample.PixelFormat);
        byte[] pixels=new byte[area.Width*area.Height],row=new byte[area.Width*4];
        try{
            for(int y=0;y<area.Height;y++){
                Marshal.Copy(IntPtr.Add(bmp.Scan0,bmp.Stride*y),row,0,row.Length);
                for(int x=0;x<area.Width;x++){
                    int blue=row[4*x],green=row[4*x+1],red=row[4*x+2];
                    pixels[y*area.Width+x]=(byte)(blue>210 && blue-red>105 && green>115 && green<190 ? 255 :
                        blue-red>34 && green>110 && blue>145 ? 250 : Math.Min(249,red));
                }
            }
        }finally{sample.UnlockBits(bmp);}
        int dpi=96;
        try{dpi=(int)GetDpiForWindow(handle);}catch(EntryPointNotFoundException){}
        if(!Down(1) || !Premiere()){Abort("cancel");return;}
        Send(token+" screen "+area.Width+" "+area.Height+" "+area.Left+" "+area.Top+" "+dpi+" "+Convert.ToBase64String(pixels));
    }
    static bool SameView(){
        if(sample==null || check.IsEmpty || !area.Contains(check))return false;
        using(Bitmap now=Grab(check)){
            for(int y=0;y<check.Height;y+=2)for(int x=0;x<check.Width;x+=2){
                if(y>46 && x>80)break;
                Color a=sample.GetPixel(check.X-area.X+x,check.Y-area.Y+y),c=now.GetPixel(x,y);
                if(Math.Abs(a.R-c.R)+Math.Abs(a.G-c.G)+Math.Abs(a.B-c.B)>75)return false;
            }
        }
        return true;
    }
    static void Command(string line){
        string[] w=line.Split(' ');
        if(w[0]=="exit"){HideAll();Application.ExitThread();return;}
        if(w[0]=="start"){
            HideAll();token=w[1];deadline=Environment.TickCount+90000;
            if(!Premiere() || !Down(1)){Abort("cancel");return;}
            mode=1;previous=origin=Cursor.Position;return;
        }
        if(w[0]!=token)return;
        if(w[1]=="stop"){HideAll();return;}
        if(w[1]=="bounds" && mode==2){
            check=Rectangle.FromLTRB(int.Parse(w[2]),int.Parse(w[3]),int.Parse(w[4]),int.Parse(w[5]));
        }
        if(w[1]=="paint" && mode==2){
            if(w.Length<8){tip.Hide();bar.Hide();return;}
            int x=int.Parse(w[2]),y=int.Parse(w[3]),width=int.Parse(w[4]),h=int.Parse(w[5]);
            Color bg=w[6]=="1"?Color.FromArgb(0,129,101):Color.FromArgb(189,40,59);
            bar.Draw(new Rectangle(x,y,width,h),bg,"");
            Caption(Cursor.Position,string.Join(" ",w,8,w.Length-8),bg);
            bar.Update();tip.Update();Send(token+" painted "+w[7]);
        }
    }
    static void Poll(){
        while(true){
            string cmd;
            lock(messages){if(messages.Count==0)break;cmd=messages.Dequeue();}
            Command(cmd);
        }
        if(mode==0)return;
        if(Down(27)||Down(2)||Down(16)||Down(17)||Down(18)||Environment.TickCount-deadline>=0||!Premiere()){Abort("cancel");return;}
        Point p=Cursor.Position;
        if(!Down(1)){
            if(mode!=2 || !tip.Visible){Abort("cancel");return;}
            tip.Hide();bar.Hide();Thread.Sleep(50);
            if(!Premiere() || !SameView()){Abort("view");return;}
            HideAll();Send(token+" up "+p.X+" "+p.Y);return;
        }
        if(mode==1){
            if(Math.Abs(p.X-origin.X)+Math.Abs(p.Y-origin.Y)<4)return;
            mode=2;Locate();
            if(mode!=2)return;
            previous=Cursor.Position;Send(token+" start "+previous.X+" "+previous.Y);
        }else if(p!=previous){previous=p;Send(token+" move "+p.X+" "+p.Y);}
    }
    public static void Run(){
        try{SetThreadDpiAwarenessContext(new IntPtr(-4));}catch(EntryPointNotFoundException){}
        tip=new Surface();tip.Opacity=.98;
        bar=new Surface();bar.Opacity=.74;
        Thread input=new Thread(new ThreadStart(delegate(){
            for(;;){string line=Console.ReadLine();lock(messages){messages.Enqueue(line??"exit");}if(line==null)return;}
        }));
        input.IsBackground=true;input.Start();
        var timer=new System.Windows.Forms.Timer();timer.Interval=16;
        timer.Tick+=delegate{try{Poll();}catch(Exception){Abort("system");}};
        timer.Start();Send("ready");Application.Run();
    }
}
