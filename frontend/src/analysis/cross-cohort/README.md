# 跨队列分析

此目录预留通用跨队列流程。现有 GMrepo 外部队列证据由 `modules/gmrepo/evaluation` 和 `modules/gmrepo/comparison` 维护，保留参考来源、属级口径及固定评估记录。

队列标识来自各数据源。群落数据集目录与发布元数据由 `analysis/datasets` 管理，分析运行与其绑定的产物由 `analysis/session/runs` 解析，样本范围由 `analysis/session/scope` 管理。MAG 发布和 GMrepo 参考快照分别由各自模块读取。

未来接入通用比较时，每份输入单独携带队列标识、数据集与修订、分析运行与产物，以及样本范围和分组。比较视图按结果提供的特征层级、单位和效应量口径展示，并保留不可比较的原因。
