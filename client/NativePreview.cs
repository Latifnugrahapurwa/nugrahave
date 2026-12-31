using System;
using System.Collections.Generic;
using System.Drawing;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Threading;
using System.Diagnostics;

public static class NativePreview {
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
    [StructLayout(LayoutKind.Sequential)]
    struct Box { public int Left,Top,Right,Bottom; }
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out Box rect);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
    static Bitmap Grab(Rectangle r){
        var b=new Bitmap(r.Width,r.Height,System.Drawing.Imaging.PixelFormat.Format32bppArgb);
        using(Graphics g=Graphics.FromImage(b))g.CopyFromScreen(r.Location,Point.Empty,b.Size);
        return b;
    }
    // One local, reduced colour sample per genuine drag. Never written to disk.
    static void Locate(string id, IntPtr handle,Point point){
        Box b;
        if(!GetWindowRect(handle,out b)){return;}
        var area=Rectangle.Intersect(Screen.FromPoint(point).Bounds,Rectangle.FromLTRB(b.Left,b.Top,b.Right,b.Bottom));
        if(area.Width<400 || area.Height<120 || area.Width*area.Height>18000000){return;}
        if(!area.Contains(point))return;
        using(var sample=Grab(area)){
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
        if(!stopped && GetForegroundWindow()==handle)
            Send(id+" screen "+point.X+" "+point.Y+" "+area.Width+" "+area.Height+" "+area.Left+" "+area.Top+" "+dpi+" "+Convert.ToBase64String(pixels));
        }
    }
    // OLE must never commit the temporary file. Only S_OK (continue)
    // and DRAGDROP_S_CANCEL are returned, including on mouse release.
    [ComVisible(true), Guid("00000121-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IDropSource {
        [PreserveSig] int QueryContinueDrag([MarshalAs(UnmanagedType.Bool)] bool escape,uint keys);
        [PreserveSig] int GiveFeedback(uint effect);
    }
    [DllImport("ole32.dll")] static extern int OleInitialize(IntPtr unused);
    [DllImport("ole32.dll")] static extern void OleUninitialize();
    [DllImport("ole32.dll")] static extern int DoDragDrop(
        [MarshalAs(UnmanagedType.Interface)] System.Runtime.InteropServices.ComTypes.IDataObject data,
        [MarshalAs(UnmanagedType.Interface)] IDropSource source,uint allowed,out uint effect);
    [ComVisible(true),ClassInterface(ClassInterfaceType.None)]
    public sealed class Preview : IDropSource {
        public bool release,accepted;
        public Point point;
        public int GiveFeedback(uint effect){accepted=(effect&1)!=0;return 0x40102;}
        public int QueryContinueDrag(bool escape,uint keys){
            if(escape || stopped || (keys&30)!=0 || Down(18) || Environment.TickCount-deadline>=0)return 0x40101;
            if((keys&1)!=0)return 0;
            point=Cursor.Position;
            release=accepted;
            return 0x40101;
        }
    }
    static volatile bool stopped;
    static volatile string token;
    static int deadline;
    static void Send(string text){Console.WriteLine(text);Console.Out.Flush();}
    static readonly System.Collections.Concurrent.BlockingCollection<string> queue=new System.Collections.Concurrent.BlockingCollection<string>();
    static void Gesture(string[] cmd){
        string id=cmd[0];
        deadline=Environment.TickCount+60000;
        if(!Down(1)||!Premiere())return;
        var hwnd=GetForegroundWindow();
        var origin=Cursor.Position;
        while(Math.Abs(Cursor.Position.X-origin.X)+Math.Abs(Cursor.Position.Y-origin.Y)<4){
            if(!Down(1)||Down(27)||stopped||Environment.TickCount-deadline>=0)return;
            Thread.Sleep(6);
        }
        string file=System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(cmd[2]));
        if(!System.IO.File.Exists(file)||!file.EndsWith(".mov",StringComparison.OrdinalIgnoreCase))return;
        var files=new System.Collections.Specialized.StringCollection();files.Add(file);
        var data=new DataObject();data.SetFileDropList(files);
        var source=new Preview();uint effect;
        if(stopped || !Down(1) || GetForegroundWindow()!=hwnd)return;
        Send(id+" dragging");
        int hr=DoDragDrop((System.Runtime.InteropServices.ComTypes.IDataObject)data,source,1,out effect);
        if(hr!=0x40101||!source.release||stopped)return;
        // Allow Premiere to remove its native drag highlight before reading the ruler.
        Thread.Sleep(110);
        if(stopped||Down(1)||GetForegroundWindow()!=hwnd||!Premiere())return;
        Locate(id,hwnd,source.point);
    }
    public static void Run(){
        try{SetThreadDpiAwarenessContext(new IntPtr(-4));}catch(EntryPointNotFoundException){}
        if(OleInitialize(IntPtr.Zero)<0)throw new InvalidOperationException("OLE initialization failed");
        Thread input=new Thread(new ThreadStart(delegate(){
            for(;;){
                string line=Console.ReadLine();
                if(line==null||line=="exit"){stopped=true;queue.CompleteAdding();return;}
                string[] cmd=line.Split(' ');
                if(cmd.Length==3 && cmd[1]=="start"){token=cmd[0];stopped=false;queue.Add(line);}
                if(cmd.Length==2 && cmd[1]=="stop" && cmd[0]==token)stopped=true;
            }
        }));
        input.IsBackground=true;input.Start();
        try{
            Send("ready");
            foreach(string line in queue.GetConsumingEnumerable()){
                string[] cmd=line.Split(' ');
                try{if(cmd[0]==token)Gesture(cmd);}
                catch(Exception){Send(cmd[0]+" error");}
                finally{Send(cmd[0]+" end");}
            }
        }finally{OleUninitialize();}
    }
}
