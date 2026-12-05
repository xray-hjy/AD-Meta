# 前端可视化开发约定

修改或新增图表前，先查看 [前端开发导航](README.md) 中的复用关系，以及 `src/shared/charts/` 中现有的实现。

- 用组件组合接入公共能力。图表框架用 `ChartFrame`，样式设置用 `ChartStyleToolbar`，全局预览用 `ChartNavigationDock`。
- 缩放工具条和全局预览由 `ChartViewportControls` 组合，通过视口的 `showZoomToolbar` 和 `showNavigation` 独立开关。使用现有相机的图表接入 `ZoomableChartViewport`，使用 ECharts 原生横向 `dataZoom` 的图表接入 `EChartDataZoomViewport`。业务图表提供数据、图形配置和必要的定位适配。
- 新需求可以由多个图表共用时，优先在公共组件增加相应配置，并验证原有调用方。
- 按绘图与交互机制选择基础实现。自绘 SVG/Canvas 数值热图和 ECharts 热图分别接入对应视口。各模块维护自己的聚类、注释、数值或离散状态、命中定位与导出语义。
- `shared` 通过 props、插槽、hook 和回调提供公共能力。队列、分析版本、结果产物和证据关联由 `analysis` 管理，业务图表继续放在对应 `modules` 目录。
- 图表通用视口放在 `charts/viewport`，绘图库适配放在 `charts/echarts`，图表外观工具放在 `charts/appearance`。`app/App.css` 和 `app/styles/workspace-components.css` 维护全局样式级联顺序。
- 群落数据集修订、分析运行及产物绑定按前端开发导航维护，MAG 发布与 GMrepo 参考快照由各模块管理。已固定的分析和评估使用其记录中的来源标识。
