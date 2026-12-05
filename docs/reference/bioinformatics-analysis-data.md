# 生物信息流程与分析数据接入

本文用于约束前端分析模块、后端导入契约和科学表述。完整上游步骤见[《AD 宏基因组生物信息分析流程摘要》](bioinformatics-analysis-workflow.md)。生物信息分析流程在本仓库外独立开发，AD-Meta 不执行 FASTQ 质控、组装、分箱或注释工具。

## 共同数据基础

公开数据库中的 AD、MCI 和健康对照宏基因组测序数据经过质量评估、低质量序列过滤和宿主污染去除后形成 Clean Reads。Clean Reads 是后续物种组成、群落功能和 MAG 重建的共同输入。

AD-Meta 只接收生物信息分析流程整理后的结构化分析结果，不读取 FASTQ、BAM、Contig 或分析工具的临时文件。

## 当前 CRR 队列的官方来源

### 官方项目身份

当前 185 个 CRR 样本来自国家基因组科学数据中心（NGDC）GSA 项目 [CRA014435](https://ngdc.cncb.ac.cn/gsa/browse/CRA014435)，对应 BioProject [PRJCA022804](https://ngdc.cncb.ac.cn/bioproject/browse/PRJCA022804)。项目标题为 **Metagenomic analysis characterizes stage-specific gut microbiota in Alzheimer's Disease**。

官方项目包含 476 名受试者，队列构成为：

| 临床分组 | 样本数 |
| --- | ---: |
| NC | 63 |
| SCS | 82 |
| SCD | 90 |
| MCI | 119 |
| AD | 122 |
| 合计 | 476 |

### 当前 185 个样本的范围

2026-10-01 下载官方元数据后，按 `CRR → CRX → SAMC` 逐条关联确认：本地清单与官方全部 AD/NC Run 集合完全一致，185 个样本的别名、SAMC、分组、年龄和性别均无冲突；物种、KO 和 MAG 的样本集合也已对照。因此当前系统使用的是 **CRA014435 项目的 AD/NC 子队列**。详见[下载与核对记录](../guides/ngdc-metadata-verification.md)。

推荐表述：

- 页面名称：`当前 AD/NC 分析结果`
- 数据来源说明：`CRA014435（PRJCA022804）AD/NC 子队列，n=185`
- 内部技术标识可以使用 `cra014435_ad_nc_185`，但不得把它写成官方数据集名称。

分组取自官方 Sample title，并保留字段出处；官方 Host disease 和 Host subject id 仍为空。当前子集选择意图、受试者匿名 ID 和临床标签定义需要团队进一步确认。

### 编号层级与样本身份

GSA 中各编号的含义如下：

| 编号前缀 | 含义 |
| --- | --- |
| PRJCA | BioProject，项目级身份 |
| CRA | GSA study，研究数据集身份 |
| SAMC | BioSample，生物样本身份 |
| CRX | Experiment，测序实验身份 |
| CRR | Run，测序运行身份 |

CRR 是测序运行编号，不等同于受试者身份。后端导入和 Manifest 必须保存 `CRR -> CRX -> SAMC -> 样本别名 -> 临床分组` 的映射；若同一受试者包含多个 run，还必须保存受试者级稳定 ID，避免把 run 数误当成样本数。

### 测序信息

官方项目登记的数据类型为人粪便宏基因组全基因组鸟枪法测序，测序平台为 Illumina NovaSeq 6000，双端 150 bp。这里记录的是项目级测序信息；具体 run 的文件大小、校验值和下载地址应以 GSA run 清单为准。

### 关联论文与下载入口

来源论文为 [Metagenomic analysis characterizes stage-specific gut microbiota in Alzheimer’s disease](https://www.nature.com/articles/s41380-025-02973-7)，*Molecular Psychiatry*，2025，DOI `10.1038/s41380-025-02973-7`；Data availability 明确将原始 reads 指向 PRJCA022804。

项目页面当前另列的关联论文包括：

1. [Impacts of host genetics on gut microbiome composition in Alzheimer's disease](https://doi.org/10.1186/s40168-026-02342-8)，*Microbiome*，2026；[PubMed 41782023](https://pubmed.ncbi.nlm.nih.gov/41782023/)。
2. [Multi-omics profiling reveals gut microbiome signatures associated with cognitive decline in Alzheimer's disease](https://doi.org/10.1016/j.isci.2026.116622)，*iScience*，2026。

下载与保存规则：

- 原始数据、run 清单和项目元数据从 [GSA CRA014435](https://ngdc.cncb.ac.cn/gsa/browse/CRA014435) 获取。
- 项目和样本级元数据从 [BioProject PRJCA022804](https://ngdc.cncb.ac.cn/bioproject/browse/PRJCA022804) 及其关联 BioSample 页面核对。
- 论文优先通过 DOI 页面、PubMed 或出版社提供的开放获取入口下载。
- 仓库只保存论文题录、DOI、项目编号和必要的可复现说明；除非许可明确允许，不把论文 PDF 直接提交到 GitHub。
- “项目关联论文”不自动等于每张本地派生矩阵的直接方法来源。每份矩阵仍需由生信组提供生成命令、软件版本、参数和输入样本清单。

### 后续接入必须保留的信息

接入新的物种、KO 或 MAG 结果时，Manifest 至少应包含：

- `project_accession`: `PRJCA022804`
- `study_accession`: `CRA014435`
- 精确的 CRR 样本清单及其数据修订版本
- CRR、CRX、SAMC、样本别名、受试者 ID 和临床分组映射
- 纳入与排除规则，以及 AD/NC 子队列形成方式
- 测序平台、读长、单双端信息
- 上游软件、版本、参数和参考数据库版本
- 丰度或覆盖度指标的定义、单位、零值规则和归一化方式
- 关联论文 DOI 和方法引用

## 当前已接入的分析数据

### Sample x Species

2026-10-16 起，当前物种输入切换为用户交付的 MetaPhlAn 4 标记结果表：

```text
taxonomy.tsv（MetaPhlAn 4 标记）-> 种级行筛选 -> 样本编号关联分组 -> 百分数除以100 -> Sample x Species
```

当前发布范围限定为 CRA014435 的 185 个 CRR AD/NC 样本（AD 122、NC 63）。
样本集合不变；新表包含 1,828 个种级特征。原始 TSV、分组表和转换规则见 `backend/storage/raw/ad-nc-species/PRJCA022804/README.md`。SGB/GGB 标识原样保留，不自动作为 NCBI TaxID 或已命名物种。

具体 MetaPhlAn 小版本、数据库、命令、质控和成功日志仍需实际运行记录，不能沿用论文作者或历史 Kraken2/Bracken 方法。历史 `raw.csv` 留存，旧版本结果保留其原始解释；MAG 分类交叉表的 Reads 观察标签仍属于其 Kraken/Bracken 来源，不等同于新物种矩阵的检出状态。

它支持群落物种组成概览、AD/NC 物种分布与差异分析、分类层级关系可视化，以及基于物种矩阵的样本结构与距离分析。

### Sample x KO

该矩阵来源于组装、基因预测、功能注释和 Reads 定量结果：

```text
Clean Reads -> Assembly -> 基因预测与功能注释 -> Reads 定量 -> Sample x KO
```

当前发布范围同样为上述 185 个 CRR AD/NC 样本。2026-10-16 起接入新版 DiTing KO 原表：9,537 个标准 KO；11 个附加功能基因标识保留在原表。丰度为上游标准化原值，平台不按百分比解释、不二次闭合。原表及样本匹配、来源校验说明见 `backend/storage/raw/ad-nc-ko-abundance/PRJCA022804/README.md`。

它描述群落整体功能组成，支持 KO 丰度、检出情况和组间差异分析，并可继续扩展 KO 到 KEGG Pathway 或 Module 的解释。`Sample x KO` 不能单独证明某项功能来自某个具体物种。

### DiTing 通路与功能指标

与新版 KO 同批交付的 `pathways_relative_abundance.tab` 包含 95 项通路及功能指标，按同一 CRR 样本表关联疾病分组，与 KO 结果共同绑定不可变数据版本。该表是 DiTing 的生物地球化学功能指标集，不能称为完整 KEGG 通路集，也不能把重叠指标相加视为组成百分比。

群落功能导航分为“KO 功能”和“DiTing 通路”。通路提供气泡概览、Cliff's delta 森林图、单通路雨云图，以及可切换的样本热图；支持原表下载、全表统计导出和点击通路联动。通路统计采用双侧 Mann–Whitney U、1,000 次组内 bootstrap 区间与覆盖全部指标的 BH 校正，未调整其他协变量。具体 DiTing 安装和数据库版本尚未注明。

## MAG 分析数据与接入状态

基因组解析宏基因组流程计划形成以下结构化分析结果：

- Final MAGs：经分箱、质量评价和去冗余获得的基因组集合。
- MAG x Taxonomy：MAG 分类层级和系统发育信息。
- Sample x MAG：不同样本中的 MAG 丰度。
- MAG x KO：不同 MAG 携带的功能信息。
- ARG、CAZyme、BGC 和代谢功能注释结果。

### 已接入的 CRR MAG 数据

生信组已交付 185 个 CRR 样本与 872 个 MAG 的 CoverM 定量结果，包括相对丰度、平均覆盖深度、被 reads 覆盖的基因组比例、比对 reads 数和 reads/base，并同时提供宽表与统一长表。原始文件归档于：

```text
backend/storage/raw/crr-mag-quantification/
```

当前 MAG 使用 `prjca022804-ad-nc` 队列记录，按原文件导入 Sample × MAG 丰度、GTDB-Tk 分类、CheckM2 质量及 dRep 去冗余关系；共 185 个样本、872 个代表 MAG 和 8,548 个成员关系。运行结果从 MySQL 的 `cohort_*` 表读取；原始结果保存在 `backend/storage/raw/ad-nc-mag/PRJCA022804/`，见 [MAG 原文件导入](../guides/mag-source-import.md)。

MAG 功能注释（MAG × KO、ARG、CAZyme、BGC 等）整体尚未做完，按用户 2026-10-01 确认标为待完成，具体子步骤以实际记录为准；完成后交付结果及运行证据。现有群落 Sample × KO 已交付，其生成链路和单位仍待说明。独立 IQ-TREE 结果未交付，完成状态待确认。最新服务器转交已补齐 CoverM 0.8.0、strobealign 0.17.0、SAMtools 1.24 的成功链路，CheckM2 1.1.0、GTDB-Tk 2.7.2/R232 成功记录，与现有 MAG 数据关联验证通过。另收到含当前 869 个细菌 MAG 的 GTDB backbone 分类定位树，但不能作为独立 IQ-TREE 产物。dRep 3.7.1 仍为用户报告版本，精确执行日志待补，详见[最新服务器核对](../guides/server-transfer-audit.md)。跨队列复现需真实独立队列，不得展示模拟结果。

## 前端分析域约定

分析工作区按科学问题组织为四个稳定分析域：

1. 群落物种：组成概览、分布与差异、分类层级、样本结构。
2. 群落功能：功能概览、检出与差异、样本结构、通路解释。
3. 物种-功能联合：已接入 PRJCA022804 队列中按样本配对的 MetaPhlAn 4 物种丰度与 DiTing KO 丰度。样本关联和 MAG 基因注释分别呈现。
4. MAG 解析：已接入丰度、GTDB 分类、CheckM2 质量和技术质控；MAG 功能注释待完成，独立跨队列复现规划中。

分析域是长期信息架构。新增分析数据类型时，应扩展导入契约、数据库模型、后端预计算和图表注册配置，不应在页面组件中临时拼接数据或增加孤立入口。

### 物种–KO 配对显著性

「物种–KO 关联 → 配对显著性」按发布版本的全队列固定检验集合。物种、KO 各取最多 100 个，按检出样本数排序，检出数相同时按平均丰度排序。界面的结果搜索、筛选和分页均在校正之后进行。

主分析按 AD/NC 分组、测序批次、性别及 10 岁年龄段分层。敏感性分析使用相同候选集合，将年龄段改为 5 岁。两次各自排除协变量缺失与单人分层样本，在纳入样本中保留零值及并列值的平均秩，计算层内中心化的秩相关。至少需要 4 个纳入样本，配对两项各自检出至少 3 次且有层内秩变化。

在同层 KO 丰度可交换的假设下，层内整体置换 KO 行 49,999 次，以相关绝对值计算双侧 p 值 `(达到或超过观测值的次数 + 1) / 50,000`。两个年龄设定各自对完整候选集合做 Benjamini–Yekutieli 校正。不可检验的配对以 p=1 参与校正，展示时保留空值。主分析按校正 q 值升序、再按相关绝对值降序排列。 [置换 p 值](https://pubmed.ncbi.nlm.nih.gov/21044043/) · [依赖情形下的 FDR 校正](https://doi.org/10.1214/aos/1013699998)

CSV 包含两种设定的效应量、p/q 值及共同检出数。JSON 另包含各自纳入的样本、矩阵与协变量版本、分层参数和随机种子。配对明细使用主分析的样本。两种设定仍基于同一队列。相对丰度构成、剩余混杂与共享测序来源均可能影响关联。 [丰度构成与相关](https://journals.plos.org/ploscompbiol/article?id=10.1371%2Fjournal.pcbi.1002687)
