# MoviePilot 视觉设计

改动用户看得到的界面之前先读本文。这里记录 MoviePilot v3 前端的视觉方向、全局设计令牌与七类业务表面的统一规范，令牌真值定义在 `src/styles/tokens.scss`、`src/utils/themePalette.ts` 与 `tailwind.config.js`，本文说明每个令牌用在哪里、为什么这样定。

## 方向

MoviePilot 同时承载影视海报浏览与全天候自动化运维。海报与剧照负责视觉温度，导航、管理卡片、表格与表单保持安静克制，靠表面明度阶梯、留白与细线分组。主题强调色与状态色只留给可交互控件、选中态和需要用户处理的信号，其余区域退回中性灰阶，让用户一眼看到亮起的颜色就知道哪里能点、哪里需要关注。

整套界面只有一种外观：不透明的平面表面，默认浅色，并通过 `prefers-color-scheme` 自动跟随系统切换为深色，应用内不提供主题、材质或配色设置。网页端、独立 PWA 与移动端原生套壳共用同一套页面令牌与卡片结构，原生套壳只接管系统顶栏、底部标签栏、操作菜单与弹出层容器，不在业务组件里分支第二套视觉样式。

## 令牌

全局令牌统一在 `src/styles/tokens.scss` 定义，并映射到 `tailwind.config.js` 的语义类名（`bg-background`、`bg-card`、`bg-muted`、`text-foreground`、`text-muted-foreground`、`text-faint`、`border-border`）。新增或修改组件一律消费语义令牌类或 `--mp-*` 变量，不在业务组件里硬编码十六进制色值、Tailwind 静态灰阶（如 `text-gray-200`、`bg-gray-800`）或脱离影像底图的 `text-white`。

| 令牌                                           | 浅色                                          | 深色                                          | 用在                                                                                                                            |
| ---------------------------------------------- | --------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `background`（`--mp-bg`）                      | `#F2F2F7`                                     | `#0B1322`                                     | 页面画布底                                                                                                                      |
| `surface` / `card`（`--mp-card`）              | `#FFFFFF`                                     | `#182235`                                     | 一级卡片、列表面板与工作台主容器                                                                                                |
| `muted`（`--mp-muted`）                        | `#F4F5F8`                                     | `#131B2B`                                     | 卡片内部分段控件槽、表格表头等嵌套分组衬底，小卡片内部底栏保持透明整卡同材质不贴灰色带                                          |
| `reading-surface`（`--mp-reading-surface`）    | 复用 `--mp-muted`                             | 复用 `--mp-muted`                             | 独立放在页面画布上的筛选栏（`.app-filter-bar`）、读数胶囊（`.mp-canvas-pill`）与顶层空态/加载态静态阅读衬底                     |
| `popover`（`--mp-popover`）                    | `#FFFFFF`                                     | `#202C42`                                     | 下拉菜单、气泡提示、抽屉与对话框                                                                                                |
| `foreground`（`--mp-fg`）                      | `#18181B`                                     | `#F2F5FA`                                     | 标题、正文与核心读数，浅色采用柔和深石板色替代刺眼纯黑                                                                          |
| `muted-foreground`（`--mp-muted-fg`）          | `#52525B`                                     | `rgba(242, 245, 250, 0.72)`                   | 卡片简介、副标题、表单说明与次要统计                                                                                            |
| `faint`（`--mp-faint`）                        | `#8E8E93`                                     | `rgba(242, 245, 250, 0.46)`                   | 占位文字、弱提示与非关键元信息                                                                                                  |
| `on-media` / `media-scrim`                     | `#F8FAFC` / 深色渐变压暗遮罩                  | `#F8FAFC` / 深色渐变压暗遮罩                  | 仅用于真实压在影视海报、剧照或截图底图上的文字与遮罩，不随浅色反转为深色字；配套 `--mp-on-media-movie/tv/rating` 色点与星标令牌 |
| `filter-pill`（`--mp-filter-pill-*`）          | `#FFFFFF` 微胶囊                              | `#182235` 微胶囊                              | 订阅无框筛选轨道（`AppFilterBar`）内的逐粒自衬底满圆胶囊与紧凑评分舱，选中态采用克制柔染语义前景                                |
| `primary`                                      | `#8D51F9`                                     | `#8D51F9`                                     | 主操作按钮、激活导航、选中态与焦点环，品牌主色固定不可自定义                                                                    |
| `success` / `warning` / `info` / `destructive` | `#248A3D` / `#D97706` / `#007AFF` / `#DC2626` | `#69C59A` / `#E4B863` / `#7C9CC4` / `#FF7B7B` | 运行正常与星级或已完成、需要注意、中性状态标签、失败与卸载删除，配套 `*-soft` 浅底与 `*-border` 描边用于全站胶囊徽标            |
| `banner-tint`（`--mp-card-accent-rgb`）        | 右侧图标局部柔和光晕                          | 品牌色 28% 至 10% 柔光渐变                    | 有图标运维卡与插件卡在浅色下保持纯净白卡加局部图标光晕                                                                          |
| `border` / `border-subtle` / `input`           | 深墨 8% / 5% / 14%                            | 纯白 8% / 5% / 14%                            | 卡片细描边、内部分隔线、输入框与次要按钮边框                                                                                    |
| `ring`（`--mp-ring`）                          | 主色 68% 混合透明                             | 主色 68% 混合透明                             | 键盘可见焦点环唯一来源                                                                                                          |
| `radius`                                       | 表面 `20px`                                   | 表面 `20px`                                   | 固定一档几何尺度：输入框 `16px`、内部控件与图标框 `14px`、浮层 `22px`                                                           |
| `shadow`                                       | 浅色双层极轻微投影                            | 无黑影，靠明度阶梯与细线分层                  | 卡片与浮层立体感，卡片内部嵌套子表面一律清除外阴影                                                                              |
| `bottom-clearance`（`--mp-bottom-clearance`）  | 按壳模式动态计算                              | 按壳模式动态计算                              | 列表滚动底部避让高度，自动适配右下角折叠悬浮按钮、PWA 底部导航栏与系统安全区                                                    |

## 明暗

- 应用只有浅色与深色两套 Vuetify 主题（定义在 `src/utils/themePalette.ts`），没有主题选择、材质开关、自定义主色、圆角档位、布局切换或附加 CSS。首帧由 `src/plugins/vuetify/theme.ts` 按系统明暗选定主题，运行时由 `useSystemColorScheme` 监听 `prefers-color-scheme` 实时切换，并在根节点同步 `data-color-scheme` 与 `color-scheme`。`index.html` 的启动层用同一媒体查询决定首屏底色。
- 原生套壳与插件外壳只跟随宿主或系统下发的明暗，插件 SDK 快照里的 `theme` 是只读的 `'light' | 'dark'`。
- 所有表面不透明，不使用 `backdrop-filter`、半透明玻璃材质或背景模糊；需要按明暗区分的 html 级样式统一挂在 `html[data-color-scheme='light' | 'dark']` 上。
- 登录页没有背景图片，画布使用主题 `background` 纯色并跟随明暗切换，登录卡片与表单使用不透明 `surface` 表面；品牌标识使用与侧栏相同的静态 `LogoMark` SVG，不加载 WebGL 或动画库。
- **三档填充-前景对比契约**：
  1. **柔底控件**（`tonal` / `outlined`，填充透明度 `≤ 15%`）：色相落在前景，文字与图标一律使用明度自适应语义前景（`--mp-primary-fg`、`--mp-success-fg`、`--mp-warning-fg`、`--mp-info-fg`、`--mp-destructive-fg`），禁止直接写原始 `color: rgb(var(--v-theme-*))`。
  2. **有色半透填充**（填充透明度 `20%~50%`）：色相由填充承担，文字统一使用高对比中性前景 `rgb(var(--v-theme-on-surface))`。
  3. **实心/近实心填充**（填充透明度 `≥ 92%`，如 `.v-btn.bg-*`、滑块气泡与筛选选中态）：文字使用 `rgb(var(--v-theme-on-*))`，与 `getTextColorForHex` 的 WCAG 亮度配对一致。

## 字体与数字

- 界面只使用系统字体，不加载任何网页字体：依次为系统 UI 字体（`-apple-system`、`BlinkMacSystemFont`、`Segoe UI`）、简体中文字体（苹方、冬青黑、微软雅黑、Noto Sans SC / 思源黑体）、`Roboto`、`Helvetica Neue`、`Arial`、`sans-serif` 与彩色表情字体。字体栈定义在 `src/@core/scss/libs/vuetify/_variables.scss` 的 `$font-family-custom`，`tailwind.config.js`、启动层、离线页、原生通行密钥页与插件外壳保持一致。正文开启 `text-wrap: pretty`，标题开启 `text-wrap: balance`。
- 字重控制在 `400`（正文）、`500`（标签与次级操作）、`600`（卡片标题与核心指标），不用粗重字重堆砌层级，字间距保持 `0`。
- 常用字号固定为四档，卡片主标题 `16px~17px`，表格与卡片正文 `14px`，紧凑副信息与胶囊标签 `12px~13px`，最弱角标不低于 `11px`。
- 所有版本号、下载次数、评分、速率、文件体积与统计计数一律挂载 `.num`（`font-variant-numeric: tabular-nums`），保证上下对齐且刷新不跳动。

## 七类表面原型

全站页面与 32 类业务卡片统一归入七种表面原型，后续新增或调优页面必须复用对应原型，不在全局主题文件里追加私有选择器

1. **海报与封面媒体卡**（`MediaCard`、`PosterCard`、`BackdropCard`、`PlayingBackdropCard` 等全铺实图卡） 底部叠 `media-scrim` 渐变遮罩，文字固定使用 `on-media`，无图占位回退到标准 `card`。
2. **影像底图运维卡**（`SubscribeCard`、`DownloadingCard`、`LibraryCard` 等） 剧照加载成功时走 `media-scrim`、`on-media` 与烟熏暗底镜头徽标，未加载或无图态回退到标准 `card` 与语义前景。
3. **品牌色插件卡**（`PluginCard`、`PluginAppCard`） 插件卡保持整卡一体材质（浅色局部图标柔光、深色透光渐变，创作者铭牌栏靠留白与字阶分层）。
4. **彩色配置摘要卡**（存储、下载器、媒体服务器、通知、规则组卡片） 沿用 `.app-card-colorful` 紧凑摘要骨架与统一内边距。
5. **高密度工作台与资源面板**（资源搜索种子行、整理历史、文件浏览、日志、缓存） 面板外框复用 `card`，工具栏与表头复用 `muted`，种子属性标签统一消费语义柔和胶囊（`*-soft` 与 `*-border`），不硬编码实底彩色色块。
6. **分组设置卡片**（各系统设置页与 `.app-grouped-list`） 桌面端使用标准 `card` 圆角与内部分隔线，移动端小屏表单行使用 `.app-responsive-input` 左说明右控件紧凑排版。
7. **弹出层与浮动导航**（对话框、底部抽屉、菜单、快捷面板、悬浮按钮） 统一消费 `popover` 表面、`--app-overlay-radius` 与 `--mp-ring` 焦点环。

## 验收

凡涉及布局、令牌、主题或卡片交互的改动，在完成类型检查、代码规范检查与受影响单测后，必须在真实浏览器中同时核验桌面宽度与手机宽度，并分别在系统浅色与系统深色下核验（可用浏览器开发者工具或 Playwright `emulateMedia({ colorScheme })` 切换），确认无文字隐身、无截断吞字、无圆角撞边且底部最后一张卡片不被悬浮栏遮挡。
