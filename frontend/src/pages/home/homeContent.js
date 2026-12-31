// 首页内容和工作区实拍素材由此统一管理。
import speciesAbundance from './assets/2026-12-09/species-abundance.webp';
import speciesPhylum from './assets/2026-12-09/species-phylum.webp';
import speciesTaxonomy from './assets/2026-12-09/species-taxonomy.webp';
import speciesSankey from './assets/2026-12-09/species-sankey.webp';
import speciesPcoa from './assets/2026-12-09/species-pcoa.webp';
import koAbundance from './assets/2026-12-09/ko-abundance.webp';
import koContribution from './assets/2026-12-06/ko-contribution.webp';
import koDetection from './assets/2026-12-09/ko-detection.webp';
import koPathways from './assets/2026-12-09/ko-pathways.webp';
import magAbundance from './assets/2026-12-09/mag-abundance.webp';
import magHeatmap from './assets/2026-12-09/mag-heatmap.webp';
import magTaxonomy from './assets/2026-12-06/mag-taxonomy.webp';
import magQuality from './assets/2026-12-09/mag-quality.webp';
import magLineage from './assets/2026-12-09/mag-lineage.webp';
import jointPca from './assets/2026-12-09/joint-pca.webp';
import jointMatrix from './assets/2026-12-09/joint-matrix.webp';
import jointGroupCorrelation from './assets/2026-12-09/joint-group-correlation.webp';
import jointDetection from './assets/2026-12-06/joint-detection.webp';
import jointQuality from './assets/2026-12-09/joint-quality.webp';
import gmrepoDirectory from './assets/2026-12-09/gmrepo-directory.webp';
import gmrepoGenera from './assets/2026-12-06/gmrepo-genera.webp';
import gmrepoQuality from './assets/2026-12-06/gmrepo-quality.webp';
import jointRankingStyle from './assets/2026-12-06/joint-ranking-style.webp';
import koContributionExport from './assets/2026-12-06/ko-contribution-export.webp';

export const HOME_SCREENSHOTS = {
  'species-abundance': { image: speciesAbundance, width: 1760, height: 1083, alt: '物种丰度对比。横向比较 AD 与 NC 组的物种丰度。' },
  'species-phylum': { image: speciesPhylum, width: 1760, height: 943, alt: '门级组成堆叠图。按样本展示主要菌门的相对丰度。' },
  'species-taxonomy': { image: speciesTaxonomy, width: 1755, height: 1239, alt: '分类层级旭日图。沿分类分支浏览组成与层级。' },
  'species-sankey': { image: speciesSankey, width: 1000, height: 555, alt: '菌群分类层级桑基图。' },
  'species-pcoa': { image: speciesPcoa, width: 1760, height: 790, alt: 'β 多样性 PCoA。用 Bray–Curtis 距离对照样本间的群落组成。' },
  'ko-abundance': { image: koAbundance, width: 1760, height: 1083, alt: 'KO 丰度对比。按 KO 编号对照 AD 与 NC 两组丰度。' },
  'ko-contribution': { image: koContribution, width: 1460, height: 834, alt: '高丰度 KO 相对贡献，横向对比 AD 与 NC 组均值，右侧有全局预览。' },
  'ko-detection': { image: koDetection, width: 1760, height: 778, alt: 'KO 检出率探索。比较各组检出比例，筛选要继续查看的 KO。' },
  'ko-pathways': { image: koPathways, width: 1760, height: 953, alt: 'DiTing 通路热图。对照各样本的通路丰度和聚类。' },
  'mag-abundance': { image: magAbundance, width: 1760, height: 1039, alt: '代表 MAG 丰度对比。并排展示 AD 与 NC 组均值。' },
  'mag-heatmap': { image: magHeatmap, width: 1760, height: 1115, alt: 'MAG 样本丰度热图。查看样本与 MAG 的丰度矩阵和聚类。' },
  'mag-taxonomy': { image: magTaxonomy, width: 1422, height: 578, alt: 'MAG 分类分布。按 GTDB 层级查看代表目录的分类数量与占比。' },
  'mag-quality': { image: magQuality, width: 1760, height: 570, alt: 'CheckM2 质量分布。按完整度、污染度等指标核查代表基因组。' },
  'mag-lineage': { image: magLineage, width: 1760, height: 523, alt: 'dRep 聚类成员与代表 MAG 的比对散点图，横轴为 ANI，纵轴为比对覆盖比例。' },
  'joint-pca': { image: jointPca, width: 1760, height: 941, alt: '物种与 KO 的配对样本概览。在两张 PCA 图之间定位同一样本。' },
  'joint-matrix': { image: jointMatrix, width: 1760, height: 1153, alt: '物种与 KO 关联矩阵，以颜色展示候选配对的 Spearman 秩相关。' },
  'joint-group-correlation': { image: jointGroupCorrelation, width: 1760, height: 978, alt: 'AD 与 NC 相关性对照。横轴为 AD 组的 Spearman 相关系数，纵轴为 NC 组的相关系数。' },
  'joint-detection': { image: jointDetection, width: 1460, height: 686, alt: '共同检出分布。按 AD / NC 或测序批次查看四类检出组合。' },
  'joint-quality': { image: jointQuality, width: 1760, height: 627, alt: '有注释 MAG 的质量散点。按注释基因数对照完整度与污染度，点选记录可查看基因注释。' },
  'gmrepo-directory': { image: gmrepoDirectory, width: 1760, height: 1140, alt: 'GMrepo 研究目录。按参考快照浏览外部研究和队列来源。' },
  'gmrepo-genera': { image: gmrepoGenera, width: 1760, height: 1100, alt: '参考菌属目录。选择菌属，继续查看跨队列证据或队列内分布。' },
  'gmrepo-quality': { image: gmrepoQuality, width: 1760, height: 1100, alt: '参考数据质量。核对纳入状态、资料覆盖及统计口径。' },
  'joint-ranking-style': { image: jointRankingStyle, width: 1422, height: 1027, alt: 'MAG 基因数图的样式设置。调整标签字号、柱宽和网格，选择显示哪些数值。' },
  'ko-contribution-export': { image: koContributionExport, width: 1460, height: 934, alt: '高丰度 KO 相对贡献图的 SVG 与 PNG 导出设置。' },
};

// 首屏按图形辨识度选图，并与图集共享相同素材目录。
export const HOME_HERO_BACKDROP = [
  HOME_SCREENSHOTS['species-phylum'],
  HOME_SCREENSHOTS['species-taxonomy'],
  HOME_SCREENSHOTS['species-sankey'],
  HOME_SCREENSHOTS['ko-detection'],
  HOME_SCREENSHOTS['ko-pathways'],
  HOME_SCREENSHOTS['joint-pca'],
  HOME_SCREENSHOTS['joint-matrix'],
  HOME_SCREENSHOTS['mag-abundance'],
  HOME_SCREENSHOTS['mag-heatmap'],
  HOME_SCREENSHOTS['mag-quality'],
  HOME_SCREENSHOTS['gmrepo-directory'],
];

const slide = (key, title, description) => ({ ...HOME_SCREENSHOTS[key], title, description });

export const HOME_CHAPTERS = [
  {
    key: 'species',
    id: 'home-species',
    label: '群落物种',
    overline: '01 / COMMUNITY TAXONOMY',
    title: ['从门到种，', '看菌群组成。'],
    description: '比较 AD 与 NC 组的物种丰度，在门级组成、分类层级和样本排序之间切换。从完整目录搜索对象，按排名分批浏览或选择研究物种。',
    features: ['AD / NC 丰度', '门级组成与分类', '样本排序'],
    action: '查看物种图表',
    route: '/analysis/abundance?dataset=ad-nc-species&chart=species',
    accent: '#2469db',
    entry: {
      title: '比较菌群组成，定位关注物种',
      description: '从 AD / NC 丰度比较入手，再用门级组成、分类层级和 PCoA 浏览群落结构。',
      action: '查看物种图集',
      direct: '进入物种分析',
    },
    slides: [
      slide('species-abundance', '物种丰度对比', '横向比较 AD 与 NC 组的物种丰度。'),
      slide('species-phylum', '门级组成堆叠图', '按样本比较主要菌门的相对丰度。'),
      slide('species-taxonomy', '分类层级旭日图', '沿分类分支浏览组成与层级。'),
      slide('species-pcoa', 'β 多样性 PCoA', '用 Bray–Curtis 距离对照样本间的群落组成。'),
    ],
  },
  {
    key: 'function',
    id: 'home-function',
    label: 'KO 功能',
    overline: '02 / COMMUNITY FUNCTION',
    title: ['从 KO 到通路，', '比较群落功能。'],
    description: '比较 KO 丰度、样本内相对贡献和组内检出率，再从 DiTing 通路查看组间效应或样本分布。',
    features: ['KO 丰度与检出', '相对贡献', 'DiTing 通路'],
    action: '查看 KO 图表',
    route: '/analysis/abundance?dataset=ad-nc-ko-abundance&chart=species',
    accent: '#0d777b',
    entry: {
      title: '从 KO 检出和贡献，查到通路',
      description: '按 KO 编号比较组间丰度与检出情况，也可查看整个群落的功能贡献和 DiTing 通路。',
      action: '查看 KO 图集',
      direct: '进入 KO 分析',
    },
    slides: [
      slide('ko-abundance', 'KO 丰度对比', '按 KO 编号对照 AD 与 NC 两组丰度。'),
      slide('ko-contribution', '高丰度 KO 相对贡献', '查看样本内相对贡献的组均值和排名覆盖。'),
      slide('ko-detection', 'KO 检出率探索', '比较各组检出比例，筛选要继续查看的 KO。'),
      slide('ko-pathways', 'DiTing 通路热图', '浏览通路在样本间的丰度变化与聚类。'),
    ],
  },
  {
    key: 'joint',
    id: 'home-joint',
    label: '物种–功能联合',
    overline: '03 / PAIRED SPECIES AND KO',
    title: ['配对物种与 KO，', '追溯功能证据。'],
    description: '在同一批样本中对照物种与 KO 的排序、关联和检出组合，并查看关联在不同测序批次中的表现。选定 KO 可追到代表 MAG 及基因注释。',
    features: ['双 PCA 与样本联动', '共同检出与批次对照', 'MAG 功能证据'],
    action: '进入联合分析工作区',
    route: '/analysis/abundance?domain=joint',
    accent: '#8a601c',
    entry: {
      title: '联查同一样本的物种与 KO',
      description: '查看配对样本、共同检出与批次对照。也可直接选择 KO，浏览代表 MAG 的注释分布。',
      action: '查看联合分析图集',
      direct: '进入联合分析',
    },
    slides: [
      slide('joint-pca', '物种与 KO 的配对样本概览', '在两张 PCA 图之间定位同一样本。'),
      slide('joint-matrix', '物种与 KO 关联矩阵', '用 Spearman 秩相关筛选值得进一步查看的配对。'),
      slide('joint-group-correlation', 'AD / NC 相关性对照', '对照同一配对在两组中的相关方向与强度。'),
      slide('joint-detection', '共同检出分布', '按 AD / NC 或测序批次查看四类检出组合。'),
      slide('joint-quality', 'KO 功能证据与 MAG 质量', '对照有该 KO 注释的代表 MAG 的完整度、污染度与注释基因数。'),
    ],
  },
  {
    key: 'mag',
    id: 'home-mag',
    label: 'MAG 解析',
    overline: '04 / GENOME-RESOLVED',
    title: ['从丰度到功能，', '查阅代表 MAG。'],
    description: '查看代表 MAG 的样本丰度、分类、质量、系统发育和功能注释，追溯代表关系与来源。',
    features: ['丰度与候选表', 'GTDB 分类', 'CheckM2 质量'],
    action: '进入 MAG 工作区',
    route: '/analysis/mag',
    accent: '#a65277',
    entry: {
      title: '查看代表 MAG 的分布与来源',
      description: '对照 AD / NC 丰度，从样本热图、分类和完整度等角度检查关注的 MAG。',
      action: '查看 MAG 图集',
      direct: '进入 MAG 解析',
    },
    slides: [
      slide('mag-abundance', 'MAG 丰度对比', '按排名比较 AD 与 NC 组的代表 MAG 丰度。'),
      slide('mag-heatmap', 'MAG 样本丰度热图', '查看样本与 MAG 的丰度矩阵和聚类。'),
      slide('mag-taxonomy', 'MAG 分类分布', '按 GTDB 层级查看代表目录的分类数量与占比。'),
      slide('mag-quality', 'CheckM2 质量分布', '按完整度、污染度等指标核查代表基因组。'),
      slide('mag-lineage', 'dRep 聚类与来源', '查看簇内成员与代表 MAG 的 ANI 和比对覆盖比例。'),
    ],
  },
  {
    key: 'gmrepo',
    id: 'home-gmrepo',
    label: '外部参考',
    overline: '05 / GMREPO REFERENCE',
    title: ['查对外部研究，', '保留来源与口径。'],
    description: '通过 GMrepo 参考资源查看公开队列、菌属分布及样本纳入状态。按来源、参考快照和对象映射状态追溯证据。',
    features: ['公开研究目录', '参考菌属检索', '纳入与核查状态'],
    action: '进入 GMrepo 参考资源',
    route: '/reference/gmrepo',
    accent: '#245c85',
    entry: {
      title: '查看 GMrepo 外部队列参考',
      description: '浏览研究目录、参考菌属与纳入规则，结合来源和快照核对可比较的记录。',
      action: '查看外部参考图集',
      direct: '查阅 GMrepo',
    },
    slides: [
      slide('gmrepo-directory', 'GMrepo 研究目录', '按参考快照浏览外部研究和队列来源。'),
      slide('gmrepo-genera', '参考菌属目录', '选择菌属，继续查看跨队列证据或队列内分布。'),
      slide('gmrepo-quality', '参考数据质量', '核对纳入状态、资料覆盖及统计口径。'),
    ],
  },
  {
    key: 'custom',
    id: 'home-customization',
    label: '自定义图表',
    overline: '06 / CHART SETTINGS',
    title: ['调整视图，', '导出所需图表。'],
    description: '按图表类型设置配色、横纵轴、标签和图例，用全局预览定位绘图区。需要报告或分析记录时，可选择 SVG 或 PNG 及图像尺寸。',
    features: ['配色与标注', '缩放与区间', 'SVG / PNG 导出'],
    action: '进入工作区调整图表',
    route: '/analysis/abundance?dataset=ad-nc-species&chart=species',
    accent: '#2469db',
    entry: null,
    slides: [
      slide('ko-contribution', '区间拖动与全局预览', '缩放或缩小浏览区间，定位关注的 KO。'),
      slide('joint-ranking-style', 'MAG 基因数图的样式设置', '调整标签字号、柱宽和网格，选择显示哪些数值。'),
      slide('ko-contribution-export', 'KO 图像的导出设置', '按需选择 SVG 或 PNG、画布尺寸及像素倍率。'),
    ],
  },
];

export const HOME_COPY = {
  brand: {
    name: '微脑智库',
    homeLabel: '微脑智库首页',
    replayLogo: '重播微脑智库 Logo 拼装动画',
    footerName: 'AD-Meta · 微脑智库',
    tagline: '面向 AD 脑肠轴研究的肠道菌群研发辅助工具',
  },
  header: {
    navigationLabel: '首页导航',
    jump: '快捷导航',
    gallery: '浏览图集',
    direct: '直接进入',
    galleryLink: label => '浏览' + label + '图集',
    showcase: '图表展示',
    foundation: '数据与方法',
    customization: '图表自定义',
    reference: '外部队列参考',
    analysis: '进入工作区',
  },
  hero: {
    title: ['从菌群组成，', '追溯到功能证据。'],
    lead: [
      '微脑智库是面向阿尔茨海默病（AD）脑肠轴研究的肠道菌群研发辅助工具。',
      '对照物种、KO 和 MAG，追溯样本检出与功能注释，查阅 GMrepo 外部队列。',
    ],
    scrollCue: '查看数据与方法',
    staticMode: '静态浏览',
    staticHint: '停止首页动画，使用普通滚动浏览图集',
    skip: '跳到分析领域',
    entryLabel: '选择分析领域',
    tabsLabel: '分析领域',
  },
  showcase: {
    eyebrow: 'EXPLORE THE ANALYSIS',
    title: '浏览分析工作区',
    description: '查看群落物种、KO、物种–功能联合、MAG 和外部参考的真实界面。',
    stageLabel: '可视化立体画廊',
    chaptersLabel: '切换展示章节',
    chapterLabel: label => label + '展示',
    featuresLabel: label => label + '可视化能力',
  },
  gallery: {
    browseHint: '轻滚切换 · 连续浏览 · 支持回看',
    nextChapterHint: '本组已看完，继续滚动看下一组 ↓',
    endHint: '本组已看完，继续向下浏览 ↓',
    previewTitle: '图表预览',
    close: '关闭 ✕',
    previous: '上一张图',
    next: '下一张图',
    label: label => label + '图集',
    open: title => '放大查看' + title,
    switchTo: title => '切换到' + title,
    previousIn: label => '上一张' + label + '图',
    nextIn: label => '下一张' + label + '图',
    count: (current, total, padded = false) => {
      const format = value => padded ? String(value).padStart(2, '0') : String(value);
      return format(current) + ' / ' + format(total);
    },
  },
  foundation: {
    eyebrow: 'DATA FOUNDATION',
    title: ['从公开数据，', '到可追溯的结果。'],
    description: '基于公开 AD 与健康对照队列，整合物种组成、群落功能与 MAG 解析结果，并按样本配对开展物种与 KO 的联合分析。可在工作区查阅数据来源、分析方法与结果。',
    cohortLabel: '当前展示队列',
    cohort: 'PRJCA022804 / CRA014435',
    groupSummary: 'AD 122 例 · 健康对照（NC）63 例',
    snapshot: { checkedAt: '2026-12-06', communityRun: 'ad-nc-community-diting-2026-10-20', magDataset: 'prjca022804-ad-nc' },
    snapshotLabel: date => '数据核对：' + date,
    metricsLabel: '当前队列的数据规模',
    metrics: [
      { key: 'samples', value: '185', label: '队列样本', note: '统一样本身份', domain: 'species' },
      { key: 'species', value: '1,828', label: '物种特征', note: '群落物种组成', domain: 'species' },
      { key: 'ko', value: '9,537', label: '标准 KO', note: '群落功能结果', domain: 'function' },
      { key: 'mag', value: '872', label: '代表 MAG', note: '质量筛选与去冗余后', domain: 'mag' },
    ],
    scopeNote: '统计对应当前队列完整结果；物种特征与代表 MAG 分别计数。',
    pipelineLabel: '数据到结果的分析路径',
    pipeline: [
      { title: '公开数据', description: '测序与样本信息' },
      { title: '质控与组装', description: 'Clean Reads · Contigs' },
      { title: '多层级解析', description: '物种 · 群落功能 · MAG' },
      { title: '查询与比较', description: '结果 · 图表 · 来源记录' },
    ],
    branchesLabel: '选择分析分支，查阅处理依据',
    branchHint: '选择一个分析分支，查看输入、处理方法与结果产物。',
    inspect: '查阅分析依据',
    collapseInspect: '收起分析依据',
    toggleLabel: label => label + '：查阅分析依据',
    detailLabel: label => label + '的分析依据',
    detailFields: { input: '输入数据', steps: '处理方法', output: '结果产物' },
    methodNote: '方法说明依据归档脚本；数量和运行参数以对应结果及运行记录为准。',
    sourceLink: '在工作区查阅方法与来源',
    branches: [
      {
        key: 'species', label: '群落物种', title: '从分类到丰度，查看菌群组成。',
        summary: '按分类层级组织物种信息，形成样本与物种对应的丰度结果。',
        result: '1,828 个物种特征',
        input: '质控与去宿主后的 Clean Reads，以及按 CRR 编号对应的样本信息。',
        steps: [
          { title: '物种分类与定量', tools: ['MetaPhlAn 4'], description: '获取各样本的群落分类组成和物种相对丰度。' },
          { title: '结果整理与样本关联', tools: ['分类与丰度表整理'], description: '保留种级特征，按样本编号关联 AD / NC 分组，组织为统一丰度矩阵。' },
        ],
        output: '物种分类信息与样本 × 物种丰度矩阵，用于分类浏览、组间比较和样本分布查看。',
      },
      {
        key: 'function', label: '群落功能', title: '从 KO 到通路，查看群落功能。',
        summary: '组织 KO 丰度及通路、功能指标，支持组间比较与样本分布查看。',
        result: '9,537 个 KO · 95 项通路与功能指标',
        input: '同一批样本的 Clean Reads 与组装产物，沿用统一样本身份和疾病分组。',
        steps: [
          { title: '群落功能分析', tools: ['DiTing'], description: '结合组装产物开展群落功能分析，生成 KO 丰度及通路、功能指标。' },
          { title: '功能结果组织', tools: ['KO 与通路结果整理'], description: '分别保留 KO 和通路指标的原始尺度，按样本编号组织用于查询与比较的结果。' },
        ],
        output: '样本 × KO 丰度矩阵与通路、功能指标；群落整体功能与 MAG 级功能注释分别组织。',
      },
      {
        key: 'joint', label: '物种–功能联合', title: '按样本配对，联查物种与 KO。',
        summary: '对照同一样本的物种组成与功能丰度，探索物种–KO 关联，并查阅对应的 MAG 注释证据。',
        result: '185 个配对样本 · 物种–KO 关联',
        input: '同一队列的物种相对丰度、KO 丰度及样本分组和批次信息，以及代表 MAG 的 KO 注释。',
        steps: [
          { title: '样本配对与排序', tools: ['样本编号', 'PCA'], description: '按样本编号对齐两套丰度矩阵，分别计算主成分并联动查看同一样本。' },
          { title: '关联计算与核查', tools: ['Spearman 秩相关', '分层置换', 'FDR 校正'], description: '在配对样本中计算相关性，对照共同检出及批次结果，并在固定候选范围内检验物种–KO 关联。' },
          { title: '按 KO 追溯注释', tools: ['KO 编号', '代表 MAG'], description: '按 KO 编号查询有对应注释的代表 MAG、注释基因及基因组质量。' },
        ],
        output: '配对 PCA、关联矩阵、共同检出与批次对照，以及 KO 对应的 MAG 注释记录，用于筛选后续研究线索。',
      },
      {
        key: 'mag', label: 'MAG 解析', title: '从基因组重建，到多角度解析。',
        summary: '关联丰度、分类、质量、系统发育与功能结果，追溯代表 MAG 的成员来源。',
        result: '872 个代表 MAG · 多维结果关联',
        input: '同一批样本的 Clean Reads、组装 Contigs 与分箱所需的回贴及覆盖信息。',
        steps: [
          { title: '组装与回贴', tools: ['MEGAHIT', 'Bowtie2'], description: '按样本组装，并生成分箱使用的比对和覆盖信息。' },
          { title: '分箱与整合', tools: ['MetaBAT2', 'SemiBin2', 'MetaDecoder', 'MAGScoT'], description: '结合多种分箱结果与标记基因证据，形成整合后的 bins。' },
          { title: '质量评估与去冗余', tools: ['CheckM2', 'dRep'], description: '评估完整度和污染度，经质量筛选与去冗余形成代表 MAG 目录。' },
          { title: '丰度、分类与系统发育', tools: ['CoverM', 'GTDB-Tk', 'IQ-TREE'], description: '定量样本丰度，关联分类注释和系统发育树，补充基因组关系。' },
          { title: '功能解析与来源关联', tools: ['DRAM2', 'DRAMMA', 'antiSMASH'], description: '查询 KO、CAZyme、MEROPS、ARG 与基因簇潜力，联查基因证据、样本覆盖及代表 MAG 来源。' },
        ],
        output: '样本丰度、分类、质量、系统发育、ARG / BGC 及来源关系，通过 MAG ID 关联查询。',
      },
    ],
    reference: {
      label: '外部队列参考',
      description: '结合 GMrepo 扩增子队列，查看菌属分布、身份核查与探索性比较结果。',
      action: '查看外部队列参考', route: '/reference/gmrepo',
    },
  },
  cta: {
    eyebrow: 'START EXPLORING',
    title: '选择分析领域，开始查看结果。',
    description: '进入主队列工作区查看图表、明细和分析来源，或查阅 GMrepo 参考资源。',
    navigationLabel: '选择分析工作区',
    actions: [
      { key: 'species', label: '查看物种结果' },
      { key: 'function', label: '查看 KO 结果' },
      { key: 'joint', label: '物种–功能联合' },
      { key: 'mag', label: '查看 MAG 结果' },
      { key: 'gmrepo', label: '打开 GMrepo 参考' },
    ],
  },
  symbols: { forward: '→', external: '↗', previous: '‹', next: '›' },
};
