; Script Inno Setup untuk Nugrahave-Setup.exe
[Setup]
; Development installer only. Enable debug manually or use the signed ZXP.
AppName=Nugrahave Premiere Extension
AppVersion=13.5.0
DefaultDirName={userappdata}\Adobe\CEP\extensions\Nugrahave
DisableProgramGroupPage=yes
OutputBaseFilename=Nugrahave-Setup
Compression=lzma
SolidCompression=yes
PrivilegesRequired=lowest

[Files]
Source: "CSXS\*"; DestDir: "{app}\CSXS"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "client\*"; DestDir: "{app}\client"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "host\*"; DestDir: "{app}\host"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "presets\built-in\*"; DestDir: "{app}\presets\built-in"; Flags: ignoreversion recursesubdirs createallsubdirs
