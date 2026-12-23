# dsh-bg-plugin

DeepSeek Harness（dsh）界面背景插件：**在「设置 → 界面背景」里上传一张图片，把它设为整个界面的背景**。不需要改 DSH 源码、不需要构建、没有第三方依赖。

![效果预览](docs/screenshot.png)

打开 DSH 的设置，左侧导航里会多出一项「界面背景」，选图、调参数都在这里完成：

![设置页](docs/screenshot-settings.png)

## 功能

- **设置页集成**：背景设置作为独立分区出现在 DSH 的设置弹窗里（`settings.section` 槽），不再有右下角悬浮按钮，页面任何角落都不会多出控件。
- **上传即用**：在设置页点击或拖入一张图片，上传后立即生效，刷新页面后依然保留。
- **玻璃拟态界面**：启用背景后，侧边栏、输入框、卡片、对话框等表面自动变成半透明「毛玻璃」，背景图从界面下方透出来；关闭背景则恢复原生外观，没有任何残留样式。
- **可调参数**：
  | 设置项 | 说明 |
  | --- | --- |
  | 启用背景 | 临时开关，不用删除图片就能对比效果 |
  | 遮罩 | 在图片上方叠一层与主题同色的半透明遮罩（亮色为白、暗色为黑），让文字更清晰，默认 30% |
  | 模糊 | 对背景图做高斯模糊（0–40px） |
  | 面板不透明度 | 控制侧边栏 / 卡片 / 输入框等表面的不透明度，调高后文字对比度更好 |
  | 适应 | `填充`（cover，铺满裁切）或 `适应`（contain，完整显示） |
  | 对齐位置 | 居中 / 顶部 / 底部 / 左侧 / 右侧 |
  | 清除 | 删除已保存的图片并恢复原生背景 |
- **明暗主题自适应**：设置页和背景遮罩都跟随 DSH 当前的亮 / 暗主题自动切换。
- **纯本地存储**：图片保存在当前浏览器（IndexedDB，失败时回退到 localStorage 的 data URL），不会上传到任何地方，也不会写入工作区。

## 安装

要求：本机已有可用的 `dsh`（`dsh web` 或 `npx @deepseek-ai/dsh web` 能启动 Web UI）。

### 方式一：安装到 `web` profile（推荐）

`dsh plugin` 会把参数转发给 profile 目录里的 pnpm，所以需要先装好 pnpm（`npm install -g pnpm`）。

在本插件目录的上一级执行：

```bash
dsh plugin --profile web add ./dsh-bg-plugin
```

然后正常启动并刷新页面：

```bash
dsh web
```

验证插件层已经进入组合（应能看到 `# == dsh-bg-plugin` 层和 `id: bg-plugin` 一行）：

```bash
dsh --profile web --dump-config
```

### 方式二：用 `--patch` 临时加载（不需要 pnpm）

新建一个 overlay 文件，例如 `bg-overlay.yml`，把 `name` 换成插件 `index.js` 的**绝对路径**：

```yaml
- insert:
    - id: bg-plugin
      name: '/absolute/path/to/dsh-bg-plugin/index.js'
```

```bash
dsh web --patch ./bg-overlay.yml
```

### 方式三：打成 tarball 分发

```bash
npm pack            # 生成 dsh-bg-plugin-0.2.0.tgz
dsh plugin --profile web add ./dsh-bg-plugin-0.2.0.tgz
```

### 安装到桌面端（Desktop profile）

桌面端（`DeepSeek Harness.exe`）读取的是 `~/.dsh/profiles/desktop`。手工安装方式：

1. 把整个插件目录复制到 `~/.dsh/profiles/desktop/plugins/dsh-bg-plugin`（至少包含 `package.json`、`index.js`、`client.js`、`assets/`、`cordis.patch.yml`）。
2. 在 `~/.dsh/profiles/desktop/node_modules/` 下建一个指向它的目录联接（Windows 用 `mklink /J`，macOS/Linux 用 `ln -s`），目录名为 `dsh-bg-plugin`。
3. 编辑 `~/.dsh/profiles/desktop/package.json`：在 `dependencies` 中加入 `"dsh-bg-plugin": "link:./plugins/dsh-bg-plugin"`，并把 `"dsh-bg-plugin"` 追加到 `dsh.profile.bundles` 数组末尾。
4. **完全退出并重新打开**桌面端，然后打开设置即可看到「界面背景」。

## 使用

1. 打开 DSH（Web UI 或桌面端），进入 **设置**（Web 端快捷键 `Ctrl+Alt+,` / `⌘⌥,`，桌面端 `Ctrl+,` / `⌘,`，或点侧栏里的设置入口）。
2. 左侧导航选择 **界面背景**。
3. 点击或拖入一张图片（JPG / PNG / WebP / GIF / AVIF，最大 25 MB），背景立即生效。
4. 按需调整启用开关、遮罩、模糊、面板不透明度、适应方式和对齐位置；点击「清除」可移除背景。

想临时关掉背景但保留图片时，把「启用背景」开关关掉即可。

## 数据与隐私

- 图片以 Blob 形式存在当前浏览器源的 IndexedDB（数据库 `dsh-bg-plugin`）；如果浏览器禁止 IndexedDB（例如某些 `file://` 场景），会退回到 localStorage 的 data URL（约 4 MB 以内），再不行则仅本次会话有效并在设置页提示。
- 设置项保存在 `localStorage` 的 `dsh-bg-plugin:settings`。
- 换浏览器、换端口（源不同）或使用隐私窗口时需要重新上传。
- 插件不发起任何网络请求，不读取工作区文件。

## 工作原理

插件由「宿主半」「注入的浏览器引擎」「浏览器端 client bundle」三部分组成，全部是手写纯文本，无需打包：

```
dsh-bg-plugin/
├── index.js               # 宿主半：Cordis 插件，注册 webserver/index-inject 监听
├── client.js              # 浏览器端 bundle：通过 settings.section 槽注册「界面背景」设置页
├── assets/
│   ├── bg.css             # 注入样式：背景舞台、主题 token 覆盖、设置页样式
│   └── bg.js              # 注入脚本：背景引擎（舞台、CSS 变量、IndexedDB 存储、公开 API）
├── cordis.patch.yml       # bundle 的 patch 层：插入 id 为 bg-plugin 的插件行
├── demo/preview.html      # 本地静态预览页（不参与运行）
├── docs/                  # 截图
└── package.json           # 声明 dsh.bundle.patch、dsh.client 与 ./client 导出
```

1. `index.js` 导出 `inject = ['webServer']`，在 `apply(ctx)` 里监听 `webserver/index-inject` 事件，向注入表追加两行：`{ kind: 'style', text: css }` 与 `{ kind: 'script', placement: 'body', text: js }`。这是 DSH 官方给插件的结构化 index 注入扩展点——Web 端由 `frontend-static` 渲染进 `index.html`，桌面端由 `desktop-host` 通过 `collectIndexInjections()` 收集后经 IPC 交给页面执行，因此两端都能生效。
2. `assets/bg.js` 是背景引擎：它在页面最前面放一个 `position: fixed; z-index: -1` 的背景舞台（图片 + 遮罩），把状态写成 `--dshbg-*` CSS 变量并切换 `html.dshbg-on`，并负责图片的本地持久化。它不再绘制任何界面，只通过 `window.__DSH_BG_PLUGIN__` 暴露 `getSnapshot() / update() / setImage() / clear()`，并在状态变化时派发 `dshbg:change` / `dshbg:ready` 事件。
3. `assets/bg.css` 的全部界面改造都挂在 `html.dshbg-on` 下。启用时：
   - 背景舞台显示出来；
   - 把 `--dsw-alias-bg-base` 覆盖为透明，让 `body`、`.frame`、主内容区不再遮挡背景；
   - 把 `--dsw-specific-sidebar-fill`、`--dsw-alias-bg-layer-1/2/3`、`--dsw-alias-card-fill`、`--dsw-specific-input-major` 等表面 token 覆盖成由「面板不透明度」控制 alpha 的 `light-dark()` 玻璃色（`!important` 用于盖过主题呈现器写在 `body` 上的行内 token）。
4. `client.js` 是浏览器端 bundle：`package.json` 声明 `dsh.client: { platform: 'web' }` 并导出 `./client`，文件以 `window.__ModuleLoader__.load({ id: 'dsh-bg-plugin', factory })` 的惰性 CJS 形式手写。激活时用 `slots.inject('settings.section', () => slots.register({ name: 'settings.section', id: 'dsh-bg-plugin', order: 40, label }, BackgroundSettings))` 往 DSH 设置导航里加一个分区（DSH 自己的设置导航就是从这个 list 槽构建的）。React 组件订阅 `dshbg:change` 读取引擎快照，把选图 / 拖拽 / 滑杆 / 开关 / 适应 / 对齐等操作转成对 `window.__DSH_BG_PLUGIN__` 的调用；宿主自带的 `Switch` / `Button` 原语存在时优先使用，缺失时回退到内置控件。

> 注意：DSH 在渲染注入行时用正则定位 `<body>` 来插入 body 行，所以 `assets/` 里的 CSS / JS 不能出现字面量的 `<body>`、`<head>` 标签（`index.js` 加载时会检查并报错），也不要出现 `</script`、`</style`。

## 兼容性

- 在 **DeepSeek Harness 0.3.0-rc.4** 的 Web UI（`dsh web`）上实测通过：设置页注册与导航、上传 / 拖拽、参数调节、启用开关、刷新后恢复、清除、明暗主题切换均正常，页面无右下角悬浮按钮。
- 依赖 DSH 0.3.x 的 `webserver/index-inject` 注入事件、客户端模块加载（`dsh.client` / `__ModuleLoader__`）、`settings.section` 槽以及 `--dsw-*` 主题 token。DSH 仍处于预览期、插件 API 可能发生破坏性变更；若未来版本槽名或 token 改名，分别调整 `client.js` 的 `slots.inject('settings.section', ...)` 与 `assets/bg.css` 顶部的 token 列表即可。

## 本地预览与调试

不启动 DSH 也可以看效果：直接用浏览器打开 `demo/preview.html`，它模拟了 DSH 的布局、主题变量和「界面背景」设置页（静态复刻，加载的是同一份 `assets/bg.css` 与 `assets/bg.js`），页面上有「切换明暗」按钮。

修改资源后，宿主在插件激活时读取一次文件，浏览器端 bundle 也由宿主按文件提供，因此需要**重启 `dsh web` 并刷新页面**（桌面端需完全退出后重开）。可先做语法检查：

```bash
node --check index.js
node --check client.js
node --check assets/bg.js
```

## 卸载

```bash
dsh plugin --profile web remove dsh-bg-plugin
```

或者临时禁用：在 profile 的 `cordis.patch.yml` 中加入

```yaml
- id: bg-plugin
  disabled: true
```

浏览器里已保存的图片可通过设置页「清除」删除，或清除该站点的站点数据。

## License

MIT
