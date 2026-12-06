# To-do King

一个**吸附在主屏顶部正中**的桌面待办组件，外形参考 iPhone 灵动岛 / Lume Desktop：平时是一条浮在顶边的圆角矩形小条，鼠标移上去像「液体」一样膨胀成完整面板，移开立刻缩回小条。

- 数据来自本地 Markdown 文件，也能在面板里直接输入新增
- 勾选 / 删除会立刻写回 `.md`，你在编辑器里改文件，组件自动刷新
- **支持多级标题**：`#` / `##` / `###` 就是这个文件里的分组，标题级别越小优先级越高（`#` 最高）；顶部一排 chip 可以按标题筛选，也能在面板里新建标题
- **拖一个 `.md` 进来就能合并**：把别的待办文件拖到组件上，新的待办会按标题（日期）并进当前文件，重复的自动跳过，原来的一条都不会被覆盖
- 面板内分两类：**待办** 与 **正在播放**（读取 Windows 媒体会话，可暂停 / 切歌），切换时背景块会滑过去
- 配色跟随 Windows 深/浅色，也可固定或自定义，全部写在 `config/theme.json`
- 字体、字号、行高、字重、圆角、缩放都能在设置面板里调（圆角默认 12px，和吸附态一致）；设置面板顶部有大纲，点一下直接跳到某一组
- 开机自启动可以直接在设置里开关，不用再跑脚本

## 长什么样

吸附态是一条圆角矩形小条：

![吸附态](docs/preview-dock.png)

悬停展开成待办面板（浅色跟随系统主题）：

![待办](docs/preview-todo.png)

切到「音乐」这一类，显示当前播放器的曲目、进度与播放控制：

![音乐](docs/preview-music.png)

深色主题：

![深色](docs/preview-dark.png)

## 快速开始

**下载安装包**：到 [Releases](../../releases) 下载 `To-do King-Setup-x.y.z.exe`，双击安装（会问要不要换安装目录、装完自动运行、桌面留快捷方式）。仓库只放源码，exe 只走 Releases。

**从源码跑**：

```bash
npm install
npm start
```

装好后也可以直接双击 `scripts/静默启动.vbs`（无黑窗）。开机自启不用跑脚本，展开面板 → 设置 → **行为** → 打开「开机自启动」即可。

首次启动会在程序目录生成：

| 路径 | 作用 |
| --- | --- |
| `data/todos.md` | 待办内容，可直接用 VS Code / Typora 编辑 |
| `config/settings.json` | 排版、行为等设置（面板里改会自动写入） |
| `config/theme.json` | 配色（可手改，保存即生效） |

## 目录结构（源码与可执行文件分离）

```
To-do King/
├─ app/                 # 主进程源码
│   ├─ main.js          # 窗口、灵动岛式形变、悬停收起、托盘、文件监听、IPC
│   ├─ preload.js       # 暴露给页面的安全接口
│   ├─ theme.js         # 主题读取 / 合并 / 解析
│   └─ now-playing.js   # 正在播放：拉起媒体脚本、解析 JSON、下发控制指令
├─ renderer/            # 界面源码
│   ├─ index.html
│   ├─ styles.css       # 全部颜色走 CSS 变量
│   ├─ app.js           # 渲染、交互、分类切换、设置面板
│   └─ markdown.js      # 轻量 Markdown 解析（带原始行号，用于回写）
├─ assets/              # 图标（PNG / ICO）
├─ scripts/
│   ├─ now-playing.ps1  # 每秒读一次系统媒体会话，输出一行 JSON
│   ├─ now-control.ps1  # 播放 / 暂停 / 上一首 / 下一首
│   ├─ 启动待办.bat      # 开发模式启动（自动装依赖）
│   ├─ 静默启动.vbs      # 开发模式静默启动
│   ├─ 开机自启-开启.bat / 开机自启-关闭.bat
│   └─ autostart-on.ps1 / autostart-off.ps1
├─ config/              # theme.example.json 入库；settings/theme 运行时生成
├─ data/                # 待办 .md（运行时生成）
├─ docs/                # 预览图
├─ .github/workflows/   # build.yml：push / tag 自动打包发版
├─ dist/                # 打包产物（npm run dist 生成，不进仓库）
└─ package.json
```

`dist/`、`node_modules/`、`data/`、`config/*.json` 都在 `.gitignore` 里，仓库只留源码。

## 打包与发布

### 分支模型

- `main`：只放能跑的稳定版，改动一律从 `dev` 合并进来
- `dev`：日常开发都在这条分支上，push 上去同样会自动出包，随便折腾
- 发版：先合并 `dev → main`，再把 `package.json` 的 version +1、打 `v*` 标签

### 自动打包（GitHub Actions）

仓库里的 `.github/workflows/build.yml` 已经把打包全自动化了：

| 触发 | 结果 |
| --- | --- |
| push 到 `main` / `dev` / 合并 PR | 构建安装版 exe，传到本次运行的 **Artifacts**（保留 30 天） |
| push `v*` 标签 | 构建 + 自动创建 GitHub **Release**，把安装包挂到附件 |
| 手动 Run workflow | 同第一行，方便临时出包 |

发版只要两步：

```bash
# 先把 package.json 的 version 改成新版本并提交
git tag v1.0.1
git push origin v1.0.1
```

版本号只有 `package.json` 一处：exe 的文件版本、exe 的文件名、Release 附件名都跟着它走。

### 版本号规则（从 1.0.0 重新起算）

`1.0.0` 是本项目重新起算的起点版本，之前的 2.x 一律作废。之后按语义化版本走：

| 变化 | 版本号 | 例子 |
| --- | --- | --- |
| 只修 bug、调参数、改文案 | 第三位 +1 | `1.0.0` → `1.0.1` |
| 加功能、改界面，兼容旧配置 | 第二位 +1，第三位归零 | `1.0.1` → `1.1.0` |
| 改了配置格式、旧数据要迁移 | 第一位 +1 | `1.1.0` → `2.0.0` |

一次完整发版的顺序（不要跳步，顺序错了会出现「标签在旧提交上」的坑）：

1. `git checkout dev`，改完代码在本地跑 `npm start` 自测
2. `npm version patch --no-git-tag-version`（或 minor / major），把 version 改掉
3. 提交并推送：`git add -A && git commit -m "..." && git push origin dev`
4. 合并稳定版：`git checkout main && git merge --ff-only dev && git push origin main`
5. 打标签并推送（这一步才真正发版）：
   ```bash
   git tag -a v1.0.1 -m "1.0.1：改了什么"
   git push origin refs/tags/v1.0.1
   ```
6. 等 Actions 的 `build v1.0.1` 变绿，Releases 页会自动多一个带 `To-do King-Setup-1.0.1.exe` 的版本
7. 装一遍这个 exe，打开设置面板右上角能看到的版本号要和标签一致

### 发版前自测清单（改动容易「顺手弄坏」别处，逐条过一遍）

改完代码、打标签之前，至少把这些跑一遍。任何一条不对就先别发版：

- [ ] 吸附条：鼠标移入展开、移开收起，**不闪、不抖、没有斜向亮带或白边**
- [ ] 展开态：标题/进度环/齿轮正常，列表分组（今天、本周…）顺序正确
- [ ] 待办 ↔ 音乐切换：滑块跟着走，两边内容都完整
- [ ] 筛选：全部 / 今天 / 本周 / 备忘，**标题要跟着变**（曾经出现过切了筛选标题还是旧值）
- [ ] 勾选一条待办：变成删除线、写回 md 文件、进度环跟着变
- [ ] ＋新待办：回车添加、Esc 取消、分组下拉正常
- [ ] 拖入一个 .md 文件：识别为**新增**条目、按日期排序，原有待办没有被替换掉
- [ ] 设置面板：左侧大纲点哪个滚到哪、滚到底时最后一个高亮正确
- [ ] 设置面板：改字号/圆角/主题（浅色、深色各看一眼），关掉重开还生效
- [ ] 开机自启动开关：打开后「启动」文件夹里有快捷方式，关掉会消失

### 发版后必做：清理上一个版本的遗留

每次发完新版，把旧版本收干净，不然 Releases 页会越堆越乱、用户也不知道该下哪个：

1. **本机旧安装**：设置 → 应用 → 卸载旧的 To-do King（新版会覆盖安装，但旧版本号会残留在列表里）
2. **本机旧安装包**：删掉 `dist/` 里上一个版本的 `To-do King-Setup-x.y.z.exe` 和 `-portable.exe`
3. **GitHub 旧 Release**：确认新版下载没问题后，删掉上一个版本的 Release 和标签

   ```bash
   gh release delete v1.0.0 --yes
   git push origin --delete v1.0.0
   git tag -d v1.0.0          # 顺手删本地标签
   ```

   没有 `gh` 就在网页上 Releases → 对应版本 → Delete，标签在 Tags 页面删
4. **Actions 旧产物**：Artifacts 只留 30 天会自动清，不用管；但要留意别把旧版本的 Artifact 当成新版发给别人

`git push origin --tags` 也能推标签，但它会把本地所有没推过的标签一起推上去，容易误发；单推一个标签更稳。

### 本地打包

```bash
npm install
npm run dist:portable  # 本地调试用：dist/To-do King-x.y.z-portable.exe（免安装，双击即用）
npm run dist           # 发版用：dist/To-do King-Setup-x.y.z.exe（单个安装包）
npm run dist:dir       # 只解包不封装，产物：dist/win-unpacked/（排查用）
```

- 打包用 **electron-builder**，`build` 配置就在 `package.json` 里，两个目标都是一份文件：
  - `nsis` → `To-do King-Setup-x.y.z.exe`（向导式安装、可选目录、建桌面/开始菜单快捷方式、装完自动运行）——**只有它会走 CI、挂到 Release**
  - `portable` → `To-do King-x.y.z-portable.exe`（免安装、双击即用，运行时自解压到 `%TEMP%`）——**只在本地 `npm run dist:portable` 时产出，CI 不构建、不上传**
- 免安装版的数据落在真身 exe 旁边：程序靠 electron-builder 给的 `PORTABLE_EXECUTABLE_DIR` 把 `config/`、`data/` 写到**真身所在目录**；开机自启的快捷方式用 `PORTABLE_EXECUTABLE_FILE` 指向真身，不会指到临时副本
  - `scripts/*.ps1` 会被当作 **extraResources** 放到 `resources/scripts`，因为 PowerShell 读不了 asar 包内的虚拟路径
- `--publish never` 是必须的：electron-builder 在 CI 里默认会尝试自己往 GitHub Releases 传产物，没有 `GH_TOKEN` 就报错中断，发布统一交给 workflow 里的 `action-gh-release`
- 手动发版：`npm run dist` → 把 `dist/To-do King-Setup-x.y.z.exe` 传到 GitHub Releases（不要传 portable）
- 本地打包下载 Electron / NSIS 慢时，先设国内镜像：
  ```powershell
  $env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
  $env:ELECTRON_BUILDER_BINARIES_MIRROR = "https://npmmirror.com/mirrors/electron-builder-binaries/"
  ```

## 待办文件怎么写

```markdown
# 今天                      ← 第一个分组会变成面板大标题

- [ ] 回复邮件 09:30        ← 行尾 HH:MM 会变成时间标记
- [ ] !! 交材料            ← 行首 ! 橙色圆圈、!! 红色圆圈（优先级）
- [x] 已完成的事            ← 打勾的行会加删除线

# 本周
- [ ] 看完一章书
> 这里可以写引用的备注
```

支持：`#` 或 `<h1>` 分组、`- [ ]` / `- [x]` 任务、无序 / 有序列表、`>` 引用、`---` 分割线、```` ``` ```` 代码块、行内 `**加粗**` `*斜体*` `~~删除线~~` `` `代码` `` `[链接](url)`。

## 配色：config/theme.json

```jsonc
{
  "mode": "auto",          // auto=跟随 Windows 应用主题；light / dark=固定
  "accent": "#4c6fff",     // 强调色：按钮、进度环、勾选圆环
  "dark": {
    "panelTop": "#252832",   // 面板顶部渐变色
    "panelBottom": "#08090d",// 面板底部渐变色
    "text": "#eef1f7",       // 主文字
    "line": "#ffffff",       // 分隔线 / 描边（按透明度叠加）
    "sheen": "#ffffff"       // 顶部高光
  },
  "light": { "...": "同上，浅色一套" }
}
```

- 允许写 `//` 注释，保存后组件会自己重读（约 0.6 秒）
- 也可以在设置面板里点色块 / 取色器，等价于改这个文件的 `accent`
- 改坏了不要紧：面板里「恢复默认」会重写一份标准文件

## 操作

| 操作 | 说明 |
| --- | --- |
| 鼠标移到顶部小条 | 展开面板（窗口只往下长，宽度不变，440ms 非线性缓动，面板一次排版好、由窗口往下揭开） |
| 鼠标移开 | 立刻淡出并收缩回小条（设置里可关掉「吸附顶部」） |
| 点「待办 / 音乐」 | 切换分类，背景块滑过去；吸附态里显示的内容也跟着换（待办进度 ↔ 当前曲目） |
| 把 `.md` 拖到组件上 | 合并这个文件里的待办：同标题的追加到组尾，新标题按日期插到对应位置，重复的自动跳过 |
| 点顶部标题 chip | 只看这个标题下的待办；「全部」回到整份文件 |
| 点「＋ 标题」 | 直接在文件末尾新建一个标题（可选一级/二级/三级），并马上往里面加待办 |
| 设置面板顶部的大纲 | 点一下直接滚到那一组设置 |
| 点圆圈 | 勾选 / 取消勾选 |
| 悬停某行右侧 × | 删除这一行 |
| 「+ 新待办」/ `Ctrl+N` | 输入框，回车添加 |
| 音乐页播放控制 | 上一首 / 播放暂停 / 下一首，按会话精确控制；点进度条可跳转 |
| 音乐页「刷新」 | 认不出播放器时点一下，重连系统媒体会话并显示找到了几个会话 |
| `Esc` | 关输入框 / 关设置 |
| 托盘图标右键 | 展开、隐藏、置顶、跟随系统配色、打开 md / theme.json、退出 |

## 常见问题

**Q：位置能拖吗？**
固定吸附在主屏顶部居中，跟随分辨率与缩放自动重算，不占用任务栏。

**Q：多显示器？**
固定主屏。切换主屏或改分辨率会自动重新居中。

**Q：改 md 后组件没反应？**
组件每 0.5 秒检查一次文件修改时间，保存后约 1 秒内刷新；如果是「另存为」换成了别的文件，需要在设置里重新选。

**Q：音乐那一栏读不到东西？**
它读的是 Windows 系统媒体会话（SMTC），播放器需要支持系统媒体控制：网易云、QQ 音乐、Spotify、Chrome / Edge（网页里的视频和音乐也算）、PotPlayer 都可以。页面底部会显示当前识别到的应用名，鼠标悬停还能看到所有会话；实在认不出来点一下「刷新」。完全没声音时显示「未在播放」是正常的——SMTC 只在真正播放时才会建会话。

**Q：多级标题算什么意思？**

`.md` 里的 `#` / `##` / `###` 就是这个文件里的分组。级别越小优先级越高：`#` 最高，`###` 最低。吸附态那条小条的「下一项」会先扫级别最高的标题，所以把最要紧的事放在 `#` 下面最合适。面板顶部那排 chip 按级别排序，点一下只看这一组；「＋ 标题」可以在文件末尾直接新建一组（选好级别、起个名字，新待办就落到它下面）。

**Q：拖进来的 .md 会把我的待办覆盖掉吗？**

不会。它只做「合并」：按标题分组，同名标题把缺的待办补到这一组末尾，新标题按标题里的日期插到合适位置（`2026年12月4号` 排在 `2026年12月5号` 前面），文件名里没日期的新分组放文件末尾。已经存在的同一条待办会跳过，不会出现两份。勾选状态也一起带过来。

**Q：数据会丢吗？**
所有内容都在 `data/todos.md` 这个纯文本里，建议放进自己的 Git 仓库或用网盘同步。

## 许可

MIT