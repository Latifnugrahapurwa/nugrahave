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
        readonly bool capture;
        public Surface(bool input) {
            capture=input; FormBorderStyle=FormBorderStyle.None; ShowInTaskbar=false;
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
                  if(!capture)p.ExStyle|=0x80020; return p; }
        }
        protected override void OnPaint(PaintEventArgs e) {
            base.OnPaint(e);
            if(!capture){
                e.Graphics.DrawRectangle(Pens.White,0,0,Width-1,Height-1);
                TextRenderer.DrawText(e.Graphics,Text,Font,ClientRectangle,ForeColor,
                    TextFormatFlags.VerticalCenter|TextFormatFlags.HorizontalCenter|TextFormatFlags.SingleLine);
            }
        }
        public void Draw(Rectangle bounds,Color color,string title) {
            Bounds=bounds; BackColor=color; Text=title; if(!Visible)Show(); Invalidate();
        }
    }
    static Surface tip,bar,shield;
    static readonly Queue<string> messages=new Queue<string>();
    static int mode,left,right,top,count,lastY,deadline;
    static bool pressed;
    static Point previous,first;
    static Bitmap ruler;
    static string token;
    static void Send(string line) { Console.WriteLine(line);Console.Out.Flush(); }
    static void HideAll(){tip.Hide();bar.Hide();shield.Hide();mode=0;}
    static void Abort(string reason){HideAll();Send(token+" cancel "+reason);}
    static void Caption(Point p,string text,Color bg) {
        var area=Screen.FromPoint(p).Bounds;int w=Math.Min(area.Width,440);
        int x=Math.Max(area.Left,Math.Min(p.X+12,area.Right-w));
        tip.Draw(new Rectangle(x,p.Y-area.Top>55?p.Y-50:p.Y+30,w,26),bg,text);
    }
    // Compare the ruler locally. No screenshot is saved or transmitted.
    static Bitmap Sample() {
        var b=new Bitmap(right-left+1,28);
        using(Graphics g=Graphics.FromImage(b))g.CopyFromScreen(left,top-17,0,0,b.Size);
        return b;
    }
    static bool SameView() {
        if(ruler==null)return false;
        using(Bitmap b=Sample()){
            int dif=0;
            for(int x=0;x<b.Width;x+=2)for(int y=0;y<b.Height;y+=2){
                Color a=b.GetPixel(x,y),c=ruler.GetPixel(x,y);
                if(Math.Abs(a.R-c.R)+Math.Abs(a.G-c.G)+Math.Abs(a.B-c.B)>110)dif++;
            }
            return dif<Math.Max(45,b.Width/6);
        }
    }
    static void Command(string line) {
        string[] w=line.Split(' ');
        if(w[0]=="exit"){HideAll();Application.ExitThread();return;}
        if(w[0]=="start"){
            HideAll(); token=w[1];deadline=Environment.TickCount+90000;
            if(!Premiere()){Abort("focus");return;}
            if(w[2]=="drag"){
                if(!Down(1)){Abort("cancel");return;}
                if(!SameView()){Abort("view");return;}
                mode=4; previous=Cursor.Position;Send(token+" start "+previous.X+" "+previous.Y);
            }else{mode=1;pressed=false; count=int.Parse(w[3]);}
            return;
        }
        if(w[0]!=token)return;
        if(w[1]=="stop"){HideAll();return;}
        if(w[1]=="next"){
            mode=2;pressed=false;return;
        }
        if(w[1]=="rows"){
            mode=3;lastY=int.MaxValue;
            var area=Screen.FromPoint(first).Bounds;
            shield.Draw(area,Color.Black,"");return;
        }
        if(w[1]=="paint" && mode==4){
            if(w.Length<8){tip.Hide();bar.Hide();return;}
            int x=int.Parse(w[2]),y=int.Parse(w[3]),width=int.Parse(w[4]),h=int.Parse(w[5]);
            Color bg=w[6]=="1"?Color.FromArgb(0,129,101):Color.FromArgb(189,40,59);
            bar.Draw(new Rectangle(x,y,width,h),bg,"");
            Caption(Cursor.Position,string.Join(" ",w,8,w.Length-8),bg);
            bar.Update();tip.Update();Send(token+" painted "+w[7]);
        }
    }
    static void RowClick(object sender,MouseEventArgs e){
        if(mode!=3)return;
        Point p=shield.PointToScreen(e.Location);
        if(e.Button==MouseButtons.Right && edges.Count>=2){FinishRows();return;}
        if(e.Button!=MouseButtons.Left || p.Y<=top || lastY-p.Y<7)return;
        lastY=p.Y;edges.Add(p.Y);
        if(edges.Count==count+1)FinishRows();
    }
    static List<int> edges=new List<int>();
    static void FinishRows(){
        HideAll();mode=5;deadline=Environment.TickCount+180;
    }
    static void Poll(){
        while(true){
            string cmd;
            lock(messages){if(messages.Count==0)break;cmd=messages.Dequeue();}
            Command(cmd);
        }
        if(mode==0)return;
        if(mode==5){
            if(Environment.TickCount-deadline>=0){
                if(ruler!=null)ruler.Dispose();ruler=Sample();
                mode=0;Send(token+" rows "+string.Join(" ",edges.ToArray()));
            }
            return;
        }
        if(Down(27)||Environment.TickCount-deadline>=0||!Premiere()){Abort("cancel");return;}
        Point p=Cursor.Position;
        if(mode==4){
            if(Down(2)||Down(16)||Down(17)||Down(18)){Abort("cancel");return;}
            if(!Down(1)){
                HideAll();
                Thread.Sleep(40);
                if(!Premiere() || !SameView()){Abort("view");return;}
                Send(token+" up "+p.X+" "+p.Y);
            }else if(p!=previous){previous=p;Send(token+" move "+p.X+" "+p.Y);}
            return;
        }
        if(mode==6)return;
        string hint;
        if(mode==3){
            hint=edges.Count==0?"Klik batas bawah V1":"Klik batas atas V"+edges.Count+(edges.Count>1?"   |   Klik kanan selesai":"");
            if(p.Y>top && p.Y<lastY)bar.Draw(new Rectangle(left,p.Y,right-left,2),Color.DeepSkyBlue,"");
        }else{
            hint=mode==1?"1/3   Klik ruler waktu di sisi kiri Timeline":"2/3   Klik ruler jauh di kanan pada tinggi yang sama";
            if(Down(1))pressed=true;
            if(pressed && !Down(1)){
                if(mode==1){left=p.X;top=p.Y;first=p;edges.Clear();}
                else{
                    if(p.X-left<140||Math.Abs(p.Y-top)>12||Screen.FromPoint(p).DeviceName!=Screen.FromPoint(first).DeviceName){Abort("ruler");return;}
                    right=p.X;
                }
                tip.Hide();mode=6;Send(token+" ruler "+p.X);return;
            }
        }
        Caption(p,hint,Color.FromArgb(22,65,111));
    }
    public static void Run(){
        try{SetThreadDpiAwarenessContext(new IntPtr(-4));}catch(EntryPointNotFoundException){}
        tip=new Surface(false);tip.Opacity=.98;
        bar=new Surface(false);bar.Opacity=.74;
        shield=new Surface(true);shield.Opacity=.10;shield.Cursor=Cursors.Cross;
        shield.MouseDown+=RowClick;
        Thread input=new Thread(new ThreadStart(delegate(){
            for(;;){string line=Console.ReadLine();lock(messages){messages.Enqueue(line??"exit");}if(line==null)return;}
        }));
        input.IsBackground=true;input.Start();
        var timer=new System.Windows.Forms.Timer();timer.Interval=16;
        timer.Tick+=delegate{try{Poll();}catch(Exception){Abort("system");}};
        timer.Start();Send("ready");Application.Run();
    }
}
