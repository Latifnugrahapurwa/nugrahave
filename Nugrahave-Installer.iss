; Script Inno Setup untuk Nugrahave-Setup.exe
[Setup]
; Development installer only. Enable debug manually or use the signed ZXP.
AppName=Nugrahave Premiere Extension
AppVersion=14.0.1
DefaultDirName={userappdata}\Adobe\CEP\extensions\Nugrahave
DisableProgramGroupPage=yes
OutputBaseFilename=Nugrahave-Setup-v14.0.1
WizardStyle=modern
CloseApplications=no
Compression=lzma
SolidCompression=yes
PrivilegesRequired=lowest

[Files]
Source: "CSXS\*"; DestDir: "{app}\CSXS"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "client\*"; DestDir: "{app}\client"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "host\*"; DestDir: "{app}\host"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "presets\built-in\*"; DestDir: "{app}\presets\built-in"; Flags: ignoreversion recursesubdirs createallsubdirs


[Tasks]
Name: "debug"; Description: "Development only - allow unsigned CEP extensions (CSXS 11/12)"; Flags: unchecked

[Registry]
Root: HKCU; Subkey: "Software\Adobe\CSXS.11"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"; Tasks: debug
Root: HKCU; Subkey: "Software\Adobe\CSXS.12"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"; Tasks: debug

[Code]
function GetFileAttributesW(lpFileName: String): LongWord;
  external 'GetFileAttributesW@kernel32.dll stdcall';

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Attr: LongWord;
begin
  Result := '';
  Attr := GetFileAttributesW(ExpandConstant('{app}'));
  if (Attr <> $FFFFFFFF) and ((Attr and $400) <> 0) then
    Result := 'Development link detected. Update the source folder directly or remove the junction before installing.';
end;
