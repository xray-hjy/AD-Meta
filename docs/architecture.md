# AD-Meta 系统架构

## 总体结构

```text
公开测序数据
    ↓ 独立生信流程（不在本仓库）
物种丰度表 / KO 丰度表
    ↓ backend/app/cli
数据校验与标准化
    ↓ backend/app/compute
探索性 BH-FDR / R 正式组成型模型
    ↓ immutable dataset revision + MySQL + JSON cache
FastAPI 只读接口
    ↓
React 页面骨架 + ECharts 可视化
```

## 后端职责

```text
backend/app/
├── api/          HTTP 路由与公开接口
├── cli/          数据导入和存储重建命令
├── compute/      表格标准化、统计计算和图表预计算
│   └── charts/   按分析领域拆分的图表 payload
├── core/         配置与数据库基础设施
└── services/     数据集查询、导入与缓存读取
```

分类层级图使用一份 canonical taxonomy hierarchy。旭日图、矩形树图和放射树图读取统一树；桑基图使用由统一树派生的 `taxonomy_sankey` projection。projection 是面向某种可视化的数据表达，不是第二套科学数据源。

GMrepo 是并列的外部参考领域：`api/gmrepo.py` 提供只读接口，参考服务加载经过 SHA-256 验证的数据包，分析服务依据身份审查计算单队列探索性结果，主数据证据服务只查询当前已发布物种 revision 的分类覆盖。参考包与主物种 / KO / MAG 表保持独立，不通过该模块改写主数据。默认包路径、版本约束和科学语义见 [GMrepo 参考数据接入](reference/gmrepo.md)。

## 前端职责

```text
frontend/src/
├── app/          路由、启动与应用外壳
├── pages/home/   正式首页、图集与动效
├── modules/      物种、群落功能、物种–KO 联合、MAG、GMrepo
├── analysis/     队列与版本、样本范围、结果、工作区和证据关联
├── shared/       API 基础、图表框架与视口、基础 UI 和设计变量
└── test/         前端测试初始化与共用辅助
```

`ChartFrame` 负责页面级标题、说明、加载、错误和空状态。图表组件只负责图表内部控件与渲染，禁止再次包裹同类卡片或重复标题。

各模块维护自己的输入语义、图表配置与专用渲染。自绘数值热图使用 `NumericHeatmapViewport`，ECharts 热图使用共享图层与相应缩放适配。

群落数据集的发布元数据在 `analysis/datasets`，运行键、关联产物与其修订由 `analysis/session/runs` 解析。样本范围、投影和审计查询分别位于 `session/scope`、`session/projections` 和 `session/results`。MAG 模块维护自己的发布记录与样本筛选，GMrepo 模块维护参考快照和固定外部评估。通用跨队列入口预留在 `analysis/cross-cohort`。目录与调用关系见 [前端开发导航](../frontend/README.md)。

`modules/joint` 通过 `/api/joint` 读取同一已发布运行中的 MetaPhlAn 4 和 DiTing KO 矩阵，按队列登记的样本编号和分组配对。配对范围、搜索、图表和导出使用已有的分析会话及共享组件。关联结果基于样本丰度，MAG 证据按同队列发布的 KO 修订和注释编号查询。目前队列覆盖页列出已登记的 PRJCA022804 配对结果。

首页独立位于 `frontend/src/pages/home/`：`HomePage.jsx` 只组合页面，文案和图集元数据集中在 `homeContent.js`，组件、首页局部样式及动画控制器分别维护。Swiper 只管理独立图集容器；首页不请求分析数据或参与科学计算，离开页面时清理全部交互实例。具体修改入口、生命周期和回归检查见 [首页维护说明](../frontend/src/pages/home/README.md)。

## 数据流

1. 导入命令读取宽表并识别 taxonomy 或 KO 数据集。
2. 严格校验样本、分组、尺度、缺失值策略和 manifest 协变量。
3. `compute/precompute.py` 生成探索性 BH-FDR 结果；已声明尺度且样本量充足时，内网 worker 运行 ANCOM-BC2 或 MaAsLin2。
4. 新结果写入 staging，校验哈希后原子移动到 revision cache，并在单个事务内切换 `current_revision_id`。
5. FastAPI 只读取当前已发布 revision；固定 revision URL 可用于复现和回滚。
6. TanStack Query hooks 获取数据，`availableArtifacts` 与 `chartRegistry` 决定实际可用导航。
7. 图表组件把 payload 映射为 ECharts option 或自绘画布的输入。统计结果以分析产物为准。

## 扩展约定

新增可视化时：

1. 先判断是否可由现有领域数据派生；同一科学数据不得复制成多套来源。
2. 重型统计、聚类、降维和大规模层级转换放在后端预计算。
3. 为专用图表 payload 使用明确的数据键，并在 API 文档中定义契约。
4. 在所属模块登记图表元数据和数据集类型，由工作区的 `chartRegistry` 组装相应入口。
5. 图表复用 `ChartFrame`、共享视口策略和设计 token。
6. 同步增加后端回归测试、前端组件测试和跨尺寸视觉验证。

新增 MAG 分析板块时，应建立独立领域模块和数据库契约，与当前物种/KO 丰度模块并列，不应把 MAG 字段塞入现有 taxonomy payload。

## MAG 功能查询库

DRAM2 的百万级基因证据使用 `mag_function_store.py` 导入为规范化、不可变 SQLite 派生库，MySQL 的 `metabolism` 模块修订报告固定文件路径、SHA-256 和字节数。库位于 `storage/derived/mag-functions/`，包含 MAG、功能、稀疏计数、基因、功能命中及原始 distill 记录；页面请求只查询索引库，不重读 raw。部署必须同时恢复 MySQL 发布记录与其引用的派生文件；旧发布的文件不得随意清除。

`mag_function_service.py` 提供功能矩阵、真实聚类树、携带者、基因区间、专题、覆盖及样本代理量。统计与聚类在后端执行，前端 `magFunctionOptions.js` 只映射 ECharts option。新增图形复用现有 ChartFrame、结果区、科研样式、导出与共享视口，科学边界和当前检查范围见 [实施记录](development/2026-10-23-mag-functional-implementation.md)。
