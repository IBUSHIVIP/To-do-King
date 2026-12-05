' 静默启动 To-do King（不弹黑窗）
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
q = Chr(34)
here = fso.GetParentFolderName(WScript.ScriptFullName)
base = fso.GetParentFolderName(here)
exe = base & "\node_modules\electron\dist\electron.exe"
If fso.FileExists(exe) Then
  sh.CurrentDirectory = base
  sh.Run q & exe & q & " " & q & base & q, 0, False
Else
  MsgBox "还没有安装依赖，请先运行 scripts\启动待办.bat", 48, "To-do King"
End If