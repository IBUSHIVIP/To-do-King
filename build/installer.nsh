; To-do King · 覆盖安装 / 升级时保住安装目录里的用户数据
;
; 1.13.0 起 data/、config/ 就在 $INSTDIR 里（数据跟着软件走）。
; 而 electron-builder 的默认卸载流程在 ${isUpdated} 时会把整个 $INSTDIR
; 挪到 $PLUGINSDIR\old-install 再删掉——不先抄一份，待办和设置就全没了。
;
; 所以在删目录之前先把 data/、config/ 复制到 %TEMP%\To-do King\keep，
; 新版本第一次启动会自己搬回原位（见 app/main.js 的 restoreAfterUpdate）。
; 应用内点「安装」升级时主进程也会做同样的暂存，两条路互不依赖、重复抄一遍也无害。

!macro customRemoveFiles
  ${if} ${isUpdated}
    SetOutPath $TEMP
    CreateDirectory "$TEMP\To-do King"
    DetailPrint "Backing up user data..."
    nsExec::ExecToLog 'cmd /c if exist "$INSTDIR\data\" xcopy /E /I /Y /Q "$INSTDIR\data" "$TEMP\To-do King\keep\data"'
    Pop $R9
    nsExec::ExecToLog 'cmd /c if exist "$INSTDIR\config\" xcopy /E /I /Y /Q "$INSTDIR\config" "$TEMP\To-do King\keep\config"'
    Pop $R9
  ${endif}

  ; 下面与 electron-builder 的默认流程保持一致：
  ; 先整体改名再删（能绕过正在被占用的文件），改名失败就还原并中止安装。
  ${if} ${isUpdated}
    CreateDirectory "$PLUGINSDIR\old-install"

    Push ""
    Call un.atomicRMDir
    Pop $R0

    ${if} $R0 != 0
      DetailPrint "File is busy, aborting: $R0"

      Push ""
      Call un.restoreFiles
      Pop $R0

      Abort `Can't rename "$INSTDIR" to "$PLUGINSDIR\old-install".`
    ${endif}
  ${endif}

  SetOutPath $TEMP
  RMDir /r $INSTDIR
!macroend
