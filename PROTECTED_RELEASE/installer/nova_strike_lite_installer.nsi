Unicode true
RequestExecutionLevel user
Name "NOVA STRIKE (Lite)"
OutFile "${__FILEDIR__}\NOVA_STRIKE_Lite_Setup.exe"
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
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NOVA STRIKE Friend Edition" "DisplayName" "NOVA STRIKE (Lite)"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NOVA STRIKE Friend Edition" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NOVA STRIKE Friend Edition" "NoModify" 1
  WriteUninstaller "$INSTDIR\Uninstall.exe"
SectionEnd

Function HasWebView2
  StrCpy $9 0
  ReadRegStr $0 HKCU "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $0 "" 0 found
  ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $0 "" 0 found
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $0 "" 0 found
  Return
found:
  StrCpy $9 1
FunctionEnd

Function CheckWebView2
  Call HasWebView2
  IntCmp $9 1 haveWv2
  DetailPrint "WebView2 Runtime not found; downloading/installing via Microsoft official Evergreen Bootstrapper (internet required for first install)..."
  File "${APP_DIR}\MicrosoftEdgeWebView2Setup.exe"
  ExecWait '"$INSTDIR\MicrosoftEdgeWebView2Setup.exe" /silent /install' $1
  Delete "$INSTDIR\MicrosoftEdgeWebView2Setup.exe"
  IntCmp $1 0 wvVerify 0 wvFail
wvVerify:
  Call HasWebView2
  IntCmp $9 1 haveWv2 0 wvFail
wvFail:
  MessageBox MB_ICONSTOP "WebView2 Runtime installation failed or no internet connection.$\r$\n$\r$\nThe Lite installer requires WebView2 Runtime. Please connect to the internet and retry, or use the full offline installer (NOVA_STRIKE_Offline_Setup.exe)." /SD IDOK
  Abort "WebView2 Runtime unavailable; installation aborted."
haveWv2:
  DetailPrint "WebView2 Runtime already installed; skipping runtime installation."
FunctionEnd

Section "Uninstall"
  Delete "$DESKTOP\NOVA STRIKE.lnk"
  Delete "$SMPROGRAMS\NOVA STRIKE\NOVA STRIKE.lnk"
  RMDir "$SMPROGRAMS\NOVA STRIKE"
  Delete "$INSTDIR\nova-strike.exe"
  Delete "$INSTDIR\icon.ico"
  Delete "$INSTDIR\MicrosoftEdgeWebView2Setup.exe"
  Delete "$INSTDIR\MicrosoftEdgeWebView2RuntimeInstallerX64.exe"
  Delete "$INSTDIR\Uninstall.exe"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NOVA STRIKE Friend Edition"
  DeleteRegKey HKCU "Software\NOVA STRIKE Friend Edition"
  RMDir "$INSTDIR"
  ; Keep user save / WebView2 user data under %LOCALAPPDATA%\com.novastrike.friendedition
SectionEnd
