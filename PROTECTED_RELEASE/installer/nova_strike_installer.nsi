Unicode true
RequestExecutionLevel user
Name "NOVA STRIKE"
OutFile "${__FILEDIR__}\NOVA_STRIKE_Windows_Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\NOVA STRIKE"
InstallDirRegKey HKCU "Software\NOVA STRIKE Friend Edition" "InstallDir"
ShowInstDetails show
SetCompressor /SOLID lzma

!define APP_DIR "${__FILEDIR__}\app"

!include "MUI2.nsh"
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"

Section "Install" SecMain
  SetOutPath "$INSTDIR"
  File "${APP_DIR}\nova-strike.exe"
  File "${APP_DIR}\icon.ico"
  Call CheckWebView2
  CreateShortcut "$SMPROGRAMS\NOVA STRIKE\NOVA STRIKE.lnk" "$INSTDIR\nova-strike.exe" "" "$INSTDIR\icon.ico"
  CreateShortcut "$DESKTOP\NOVA STRIKE.lnk" "$INSTDIR\nova-strike.exe" "" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "Software\NOVA STRIKE Friend Edition" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NOVA STRIKE Friend Edition" "DisplayName" "NOVA STRIKE"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NOVA STRIKE Friend Edition" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NOVA STRIKE Friend Edition" "NoModify" 1
  WriteUninstaller "$INSTDIR\Uninstall.exe"
SectionEnd

Function CheckWebView2
  ReadRegStr $0 HKCU "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $0 "" 0 haveWv2
  ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $0 "" 0 haveWv2
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $0 "" 0 haveWv2
  DetailPrint "Installing WebView2 Runtime offline (MicrosoftEdgeWebView2RuntimeInstallerX64.exe) ..."
  File "${APP_DIR}\MicrosoftEdgeWebView2RuntimeInstallerX64.exe"
  ExecWait '"$INSTDIR\MicrosoftEdgeWebView2RuntimeInstallerX64.exe" /silent /install' $1
  Delete "$INSTDIR\MicrosoftEdgeWebView2RuntimeInstallerX64.exe"
  Goto done
haveWv2:
  DetailPrint "WebView2 Runtime already installed."
done:
FunctionEnd

Section "Uninstall"
  Delete "$DESKTOP\NOVA STRIKE.lnk"
  Delete "$SMPROGRAMS\NOVA STRIKE\NOVA STRIKE.lnk"
  RMDir "$SMPROGRAMS\NOVA STRIKE"
  Delete "$INSTDIR\nova-strike.exe"
  Delete "$INSTDIR\icon.ico"
  Delete "$INSTDIR\MicrosoftEdgeWebView2RuntimeInstallerX64.exe"
  Delete "$INSTDIR\Uninstall.exe"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NOVA STRIKE Friend Edition"
  DeleteRegKey HKCU "Software\NOVA STRIKE Friend Edition"
  RMDir "$INSTDIR"
  ; Keep user save / WebView2 user data under %LOCALAPPDATA%\com.novastrike.friendedition
SectionEnd
