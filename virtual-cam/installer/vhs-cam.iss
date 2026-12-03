#define MyAppName "VHS // DECK-96 Virtual Camera"
#define MyAppShortName "VHS Virtual Camera"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "bros-help"
#define MyAppURL "https://github.com/bros-help/vhs-generator"
#define MyAppExeName "vhs-cam.exe"

[Setup]
AppId={{8B8F0D9C-4E12-4F55-9D6E-2D9B3C1996A0}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}/issues
AppUpdatesURL={#MyAppURL}/releases
DefaultDirName={autopf}\VHS-DECK-96
DefaultGroupName={#MyAppShortName}
AllowNoIcons=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir=..\dist\installer
OutputBaseFilename=vhs-cam-setup
SetupIconFile=..\assets\vhs-icon.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
ChangesEnvironment=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "polish"; MessagesFile: "compiler:Languages\Polish.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "addtopath"; Description: "Add vhs-cam.exe to user PATH (use from PowerShell / CMD)"; GroupDescription: "System Integration"

[Files]
Source: "..\dist\vhs-cam\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\assets\vhs-icon.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppShortName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\vhs-icon.ico"
Name: "{group}\{#MyAppShortName} (Test Signal)"; Filename: "{app}\{#MyAppExeName}"; Parameters: "--test --preset worn --preview"; IconFilename: "{app}\vhs-icon.ico"
Name: "{group}\Documentation (README)"; Filename: "{app}\README.md"
Name: "{group}\{cm:UninstallProgram,{#MyAppShortName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppShortName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\vhs-icon.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppShortName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[Code]
const
  EnvKey = 'Environment';

function NeedsAddPath(Param: string): boolean;
var
  OrigPath: string;
begin
  if not RegQueryStringValue(HKEY_CURRENT_USER, EnvKey, 'Path', OrigPath) then
  begin
    Result := True;
    exit;
  end;
  Result := Pos(';' + UpperCase(Param) + ';', ';' + UpperCase(OrigPath) + ';') = 0;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  OrigPath: string;
  AppDir: string;
begin
  if (CurStep = ssPostInstall) and WizardIsTaskSelected('addtopath') then
  begin
    AppDir := ExpandConstant('{app}');
    if RegQueryStringValue(HKEY_CURRENT_USER, EnvKey, 'Path', OrigPath) then
    begin
      if NeedsAddPath(AppDir) then
      begin
        if (Length(OrigPath) > 0) and (OrigPath[Length(OrigPath)] <> ';') then
          OrigPath := OrigPath + ';';
        RegWriteStringValue(HKEY_CURRENT_USER, EnvKey, 'Path', OrigPath + AppDir);
      end;
    end
    else
    begin
      RegWriteStringValue(HKEY_CURRENT_USER, EnvKey, 'Path', AppDir);
    end;
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  OrigPath, AppDir, Target: string;
  P: Integer;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    if RegQueryStringValue(HKEY_CURRENT_USER, EnvKey, 'Path', OrigPath) then
    begin
      AppDir := ExpandConstant('{app}');
      Target := ';' + AppDir;
      P := Pos(UpperCase(Target), UpperCase(OrigPath));
      if P > 0 then
      begin
        Delete(OrigPath, P, Length(Target));
        RegWriteStringValue(HKEY_CURRENT_USER, EnvKey, 'Path', OrigPath);
      end
      else if UpperCase(Copy(OrigPath, 1, Length(AppDir))) = UpperCase(AppDir) then
      begin
        Delete(OrigPath, 1, Length(AppDir));
        if (Length(OrigPath) > 0) and (OrigPath[1] = ';') then
          Delete(OrigPath, 1, 1);
        RegWriteStringValue(HKEY_CURRENT_USER, EnvKey, 'Path', OrigPath);
      end;
    end;
  end;
end;
