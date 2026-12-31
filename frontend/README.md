# 前端开发导航

React 19 + Vite 6。运行要求 Node.js 22.12 或更新版本；依赖以 `package-lock.json` 为准。

浏览器回归使用 `npm run test:e2e`；先安装后端 `backend/.venv` 的开发依赖及 `npx playwright install chromium`。测试的 Python 路径、端口和独立临时数据在 `e2e/environment.js` 中维护，支持 Windows 与 Linux。

`e2e/fixtures.js` 在临时目录生成八样本合成输入，明确标注为 UI fixture，使用独立 SQLite 且不连接 R worker 或科研数据库。无障碍用例检查减少动态效果下的稳定内容，动效用例单独恢复动画；浏览器测试通过不代表正式统计模型或科研发布数据已重新验证。

## 目录职责

```text
frontend/
├── src/
│   ├── index.jsx            浏览器入口
│   ├── app/                 应用启动、路由和全局错误处理
│   ├── pages/home/          正式首页、文案、图集、动效和局部样式
│   ├── modules/
│   │   ├── species/        群落物种 · 丰度、箱线图、差异热图、分类层级、PCA/PCoA
│   │   ├── function/       群落功能 · KO 丰度探索、检出、差异、贡献与 DiTing 通路
│   │   ├── mag/            MAG · 工作区、样本热图、质量、注释、来源和系统发育树
│   │   ├── gmrepo/         GMrepo · 目录、菌属比较、WGS 及外部证据评估
│   │   └── joint/          物种–KO 配对概览、关联矩阵与排序、功能证据及队列覆盖
│   ├── analysis/
│   │   ├── workspace/      群落分析工作区与分析导航
│   │   ├── catalog/        模块、数据域和图表登记
│   │   ├── cohorts/        跨模块使用的队列目录查询
│   │   ├── datasets/       群落数据集、发布摘要、指定修订说明及已发布图表
│   │   ├── session/        分析运行与产物、样本范围、投影、对象池及结果审计
│   │   ├── abundance/      物种和 KO 共用的 AD/NC 丰度排行
│   │   ├── evidence-links/ 群落、MAG 与参考证据的链接和接口
│   │   └── cross-cohort/   通用跨队列比较的边界说明与后续入口
│   ├── shared/
│   │   ├── charts/         框架、视口、图形基础、配色和导出
│   │   ├── api/            请求基础设施与生成的 OpenAPI 类型
│   │   ├── ui/             通用输入、反馈和交互控件
│   │   ├── data-display/   可组合的数据列表、表格和选择工作区
│   │   └── …               布局、无障碍、品牌素材、全局样式和工具函数
│   └── test/                Vitest 初始化与共用测试辅助
├── e2e/                     浏览器端流程与可访问性用例
├── scripts/                 构建、契约核对和 E2E 准备工具
└── public/                  必须原路径访问的静态资源
```

`index.html`、npm 清单、锁文件和工具配置留在前端根目录。`e2e/`、`scripts/` 和 `public/` 随源码维护。`node_modules/`、`dist/`、`coverage/`、`output/` 和 `.tmp/` 是本地依赖、产物或缓存。Windows 的 `.tmp/runtime/` 还可能有启动流程正在使用的 Node 和 R，清理前需确认本机运行方式。

## 找到修改入口

| 需求 | 入口 |
| --- | --- |
| 首页文案、图集和入口链接 | `src/pages/home/homeContent.js` |
| 首页布局、滚动动画、Logo、维护约定 | [首页维护说明](src/pages/home/README.md) |
| 路由 | `src/app/AppRouter.jsx` |
| 图表注册与领域能力 | `src/analysis/catalog/` 组合登记，各模块的 `definition.js`、物种和群落功能的 `chartDefinitions.js` 维护具体配置 |
| 队列、数据集及分析运行 | `src/analysis/cohorts/`、`src/analysis/datasets/`、`src/analysis/session/runs/` |
| MAG 专用页面、发布和热图 | `src/modules/mag/workspace/MagWorkspacePage.jsx`、`src/modules/mag/releases/`、`src/modules/mag/heatmap/` |
| 共享图表和视口控件 | `src/shared/charts/` |
| 数据契约与整体架构 | [系统架构](../docs/architecture.md)、[API 契约](../docs/reference/api.md) |

## 共享图表基础组件

共享组件集中在 `src/shared/charts/`。业务图表通过组件、hook、配置和回调接入基础能力，每个模块保留自己的数据转换、交互状态和业务说明。

```text
src/shared/
├── charts/
│   ├── frame/               图框、可折叠结果区、动作与工具栏插槽
│   ├── appearance/          图形设置控件、偏好存储、标签测量与截断
│   ├── palettes/            分类、连续及分组配色控件
│   ├── viewport/            绘图区、相机计算、页面视野和通用缩放控件
│   │   └── navigation/      缩略图、摇杆、全局预览面板及摆放计算
│   ├── echarts/             ECharts 注册、原生 dataZoom、页面导航与缩略图适配
│   ├── heatmap/             矩阵视口、数值色阶、状态单元格、缩略图绘制
│   ├── bars/、boxplot/      各自的通用图形、比例尺和设置
│   ├── facets/              分面容器与单图放大对话框
│   ├── surfaces/            视口、分面和导出等能力的组合组件
│   └── export/              导出菜单、尺寸计算、图像渲染和打包
├── ui/
│   ├── selection/          下拉框、搜索建议、分段控制和选项动画
│   ├── feedback/           加载、空状态、错误与状态指示灯
│   └── overlay/            提示框与浮层生命周期
├── data-display/            表格、分页、指标、结果摘要及选择工作区布局
├── layout/                  应用框架、侧栏状态与布局样式
├── brand/                   品牌组件、启动图形样式与 assets/
├── api/                     请求与缓存基础、生成的 OpenAPI 类型
├── accessibility/           色觉辅助的全局状态
├── lib/                     下载、防抖、文本转义等通用工具
└── styles/                  全局基础样式与设计变量
```

增加自绘图交互时，从 `charts/viewport/` 接入。ECharts 专用的预览生成、页面导航和原生范围同步在 `charts/echarts/`。图像设置面板直接用 `imageExportSize.js` 的尺寸计算，实际渲染和下载时再走 `chartExport.js`。搜索控件接收各模块传来的候选项，MAG 目录映射在 `modules/mag/abundance/magCatalogSuggestions.js`。

全局 CSS 由 `app/App.css` 和 `app/styles/workspace-components.css` 按顺序装配。分类图、降维图和物种热图的布局样式与各自图表放在一起，跨工作区主题和混合覆盖规则由 App 层维护。续接全局规则时，通过现有入口确认其级联位置。

| 能力 | 接入方式 |
| --- | --- |
| 标题栏、图形样式和导出 | `ChartFrame` 提供工具栏和动作插槽，通过 `ChartStyleToolbar` 配置当前图表的字段。 |
| 图像导出面板 | `ChartExportMenu` 统一提供 SVG / PNG、尺寸、清晰度和本机默认设置，通过工作区主题变量继承配色。 |
| 视口控件 | `ChartViewportControls` 组合 `ChartZoomControls` 和 `ChartNavigationDock`。业务图表通过视口的 `showZoomToolbar` 和 `showNavigation` 独立控制缩放工具条与全局预览。 |
| 全局预览交互 | `ChartNavigationDock` 悬停展开，移开收起，点击固定。在缩略图内滚轮缩放、拖动视野框定位。全图可见时停止缩小，主图滚轮用于页面滚动。拖动标题或用方向键移窗，双击标题归位。窗口内按 Esc 或点击收起按钮可关闭。 |
| 按图形选择导航方式 | 丰度图的区间手柄随类别轴换向，全局预览同步主图方向。热图保留二维缩略图与视野框。树图、桑基图使用自身坐标定位，超长图以当前可见区域限制浮窗。普通滚轮保留页面滚动。 |
| 基于相机的缩放浏览 | `ZoomableChartViewport` 把共享视口控件接到图表相机。 |
| 树图注册 | `TreeEChart` 提供 ECharts 树图基础注册。物种模块维护分类树、桑基布局和钻取，MAG 模块维护功能树配置及自绘系统发育树。 |
| ECharts 原生横向缩放 | `EChartDataZoomViewport` 对接单绘图区、单类别横轴的 `slider` 与 `inside`。缩放工具条、原生滑块和全局预览共用同一个范围。`nativeColumnWidth` 设置 1:1 的列宽，`formatRange` 可显示样本区间等业务文字。 |
| ECharts 缩略图生成 | `renderEChartPreview` 从业务图表配置生成 SVG 缩略图，按需传入精简后的显示配置。 |
| 堆叠图分类配色 | `extendCategoricalPalette` 保留所选配色方案的原色，按色差补足所需颜色。门级堆叠图按当前范围的完整分类列表分配颜色，样本排序和低丰度合并沿用保留门类的颜色。 |

门级组成的样本堆叠柱状图和门级丰度热图同时启用缩放工具条与全局预览。分组条形图只启用缩放工具条。

### 热图与其他图形的复用关系

| 基础实现 | 调用方 | 各模块维护的能力 |
| --- | --- | --- |
| 自绘数值热图的 `NumericHeatmapViewport`、`createHeatmapPreview` | 物种差异热图、MAG 样本丰度热图 | 共用转置后的视野定位和矩阵缩略图绘制。物种维护 SVG、聚类和数值口径，MAG 维护 Canvas/SVG、旁注、命中定位和转置动画。 |
| ECharts 数值热图的 `numericHeatmapOption`、`NumericHeatmapSurface` | 门级组成、KO 检出、DiTing、GMrepo 和 MAG 功能等 | 各图的单位、色阶范围、缺失值、分组注释与挂载视口。门级组成沿用 ECharts 原生缩放，DiTing 和 GMrepo 可用 `ResearchChartSurface` 组合视口与面板。 |
| 离散状态图的 `StateHeatmapSurface`、`heatmapStateCells` | MAG 功能图及系统发育树的 KO 证据轨道 | 功能命中、未命中和不可评价的离散含义。系统发育树保留独立 SVG 树、轨道对齐和窗口渲染。 |
| `ZoomableGroupedBarChart`、`NativeGroupedBarSurface` | 物种/KO 丰度排行、门级组成、KO 效应和 MAG 丰度等分组条形图 | 排序、筛选、误差与注释、业务单位、空状态和交互动作。 |

### 接入图像导出

- `useChartExport` 负责异步导出的进行中、成功和失败状态，同一图表进行中只接受一次请求。各图提供完整导出源和自己的结果提示。ECharts 使用 `applyChartExportSettings` 处理尺寸，SVG 与 ECharts 的 PNG 渲染共用像素上限计算。
- `renderEChartPreview` 从完整配置生成导航缩略图，统一取消动画、视窗裁切和交互组件。调用方提供各自的轴、图例、色阶和矩阵选项。
- ECharts 使用 `exportConfig.menu` 和 `frameActions` 接入标题栏。子图可用 `menu.placement: 'inline'` 将入口留在自己的画布旁。完整视野、重排和绘图说明仍由图表的 `fullDataZoom`、`buildOption` 或 `prepareOption` 决定。
- 自绘图通过 `ChartFrameActionGroup` 提供 `id: 'export'`、`supportsCustomSize: true`、`suggestedSize` 和 `onClick({ format, width, height, pixelRatio, sizeMode })`。SVG 画布可用 `exportSvgElement` 输出保留原始比例的 SVG 或 PNG。
- 分页、复核数据和坐标下载可以通过 `settingsContent`、`downloadLabel` 或 `secondaryAction` 接入同一面板。需要独立保存偏好时，可为 `ChartExportMenu` 提供 `storageKey`。

## 放置与依赖约定

- 单页面专用组件、动画和样式放在该页面目录；多个页面确实共用时再放进共享目录。
- `app` 负责组合路由，`analysis` 负责跨模块的分析上下文，`modules` 按业务能力维护。模块之间通过队列、运行和证据接口协作。`shared` 仅依赖共享基础设施，ESLint 会检查其反向引用。
- 队列目录和数据集目录分别由 `analysis/cohorts` 与 `analysis/datasets` 开展查询。样本范围与结果版本由 `analysis/session` 管理。通用跨队列比较在 `analysis/cross-cohort` 预留，现有 GMrepo 外部评估和多候选对照留在 GMrepo。联合模块从 `modules/joint/definition.js` 登记状态。
- 页面入口负责组合；文案配置、布局样式、数据请求和交互控制器分别维护。不要为了一个视觉调整把业务逻辑塞进样式或文案配置。
- 首页样式由 `pages/home/styles/index.css` 导入，全部限定在 `.admeta-home`；分析工作区的全局样式不承载首页规则。
- 首页截图使用本地 import，由 Vite 打包；`docs/development/`、`docs/previews/` 的 Demo 是历史设计参考，应用不依赖它们。
- 使用外部动画实例时，通过 hook 创建并清理；监听器、计时器、RAF、WAAPI 与 Swiper 均在退出时释放。
- 修改公共图表先确认各领域的数据语义，遵循项目的科研表述边界。

## 队列、发布与运行的边界

| 标识与代码入口 | 职责 |
| --- | --- |
| `cohorts` | 查询跨模块共用的队列目录。目前 MAG 队列目录同时供 MAG 工作区和 GMrepo 来源核对使用。 |
| `datasets` | `datasetSlug` 定位数据集，`datasetRevision` 定位其修订。最新发布摘要与指定修订说明分别查询。 |
| `session/runs` | `runKey` 定位分析运行，`artifactKey` 定位其绑定产物。`resolveAnalysisSource` 根据运行约束数据集，数据说明优先读取产物绑定的修订。 |
| `session/scope`、`session/projections`、`session/results` | 分别维护样本与特征范围、图表投影、投影审计与完整结果接口，继续使用原有运行与产物键。 |
| `modules/mag` | `releases` 维护发布选择与查询，`scope` 维护 MAG 的样本过滤，`workspace` 负责组装页面。 |
| `modules/species`、`modules/function` | 物种的箱线图复核和降维预览就近维护。功能的 KO 与通路联动位于 `exploration`，DiTing 请求按数据集及其修订定位，并保留各入口的样本范围。 |
| `modules/gmrepo` | 参考快照、主队列运行与归档评估各自保留标识。`api/reference`、`api/evaluation`、`api/comparison` 分别服务参考浏览、单对象证据、多候选对照。 |

## 本地运行与验证

在本目录运行：

```sh
npm ci
npm run dev
npm test -- --maxWorkers=2
npm run lint
npm run typecheck
npm run build
```

`dev` 同时启动后端和前端，需要先完成[本地环境配置](../docs/guides/runbook.md)。只启动前端可用 `npm run start`；API 默认代理到 `127.0.0.1:8000`。构建预览使用 `npm run preview`。

Vitest 验证行为和资源清理，不证明真实布局或动画观感。页面交界、图集首尾、窄屏和减少动态效果还需要浏览器检查。
