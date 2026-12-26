' Stratagem launcher: starts it quietly (no black window) and opens it in its own app window.
Option Explicit
Dim sh, fso, dir, url, i, browser
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
url = "http://127.0.0.1:5204"
If Not IsUp() Then
  sh.CurrentDirectory = dir
  If Not fso.FolderExists(dir & "\data") Then fso.CreateFolder(dir & "\data")
  sh.Run "cmd /c node serve.js >> ""data\stratagem.log"" 2>&1", 0, False
  For i = 1 To 80
    WScript.Sleep 250
    If IsUp() Then Exit For
  Next
  If Not IsUp() Then
    MsgBox "Stratagem didn't start. It needs Node.js, a free program from nodejs.org. Install it, then try again." & vbCrLf & "Details: " & dir & "\data\stratagem.log", vbExclamation, "Stratagem"
    WScript.Quit 1
  End If
End If

  browser = FirstFile(Array( _
    sh.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Microsoft\Edge\Application\msedge.exe", _
    sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\Microsoft\Edge\Application\msedge.exe", _
    sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\Google\Chrome\Application\chrome.exe", _
    sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Google\Chrome\Application\chrome.exe"))
  If browser <> "" Then
    sh.Run """" & browser & """ --app=" & url & " --window-size=1500,940", 1, False
  Else
    sh.Run url, 1, False
  End If

Function IsUp()
  Dim http
  IsUp = False
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 700, 700, 700, 700
  http.open "GET", url & "/api/ping", False
  http.send
  If Err.Number = 0 Then
    If http.status = 200 Then IsUp = True
  End If
  Err.Clear
  On Error GoTo 0
End Function

Function FirstFile(paths)
  Dim p
  FirstFile = ""
  For Each p In paths
    If fso.FileExists(p) Then
      FirstFile = p
      Exit Function
    End If
  Next
End Function
