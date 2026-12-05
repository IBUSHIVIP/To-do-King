@echo off
chcp 65001 >nul
cd /d "%~dp0.."
echo To-do King - 开发模式启动（需要 node_modules）
if not exist "node_modules\electron\dist\electron.exe" (
  echo 正在安装依赖，首次需要几分钟...
  call npm install --registry=https://registry.npmmirror.com
)
start "" "%~dp0..\node_modules\electron\dist\electron.exe" "%~dp0.."