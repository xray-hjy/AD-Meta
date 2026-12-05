import { PCA_FEATURE_SELECTION_METHOD } from '../../../modules/species/ordination/ordinationPolicy';
import ChartContextBar from '../../../shared/charts/frame/ChartContextBar';
import { DatasetSemanticsNotice } from '../../datasets/DatasetDescription';

const SCOPE_LABELS = {
  cohort: '全部样本',
  group: '分组样本',
  subset: '自定义子集',
  sample: '单个样本',
};

function projectionSummary(data) {
  const projection = data.projection;
  const payload = data.payload || {};
  const featureLabel = data.featureLabel || '物种';
  const selection = projection.featureSelection?.mode === 'explicit' ? projection.featureSelection : null;
  const selectionSummary = selection
    ? `自选 ${selection.requestedCount} 个${featureLabel} · 展示 ${projection.returnedFeatureCount ?? selection.selectedCount} 个` : '';
  const selectionDetails = selection?.unavailableCount > 0
    ? [`${selection.unavailableCount} 个自选${featureLabel}未达到当前图的展示条件`] : [];
  const ranked = projection.rankedDisplay;
  if (ranked && (ranked.unpaged || ranked.pageCount > 1 || ranked.mode === 'all')) {
    return {
      headline: [ranked.unpaged ? `整批展示 ${ranked.selectedCount.toLocaleString()} 个${featureLabel}`
        : `当前批展示 ${projection.returnedFeatureCount}/${ranked.selectedCount.toLocaleString()} 个${featureLabel}`],
      details: [`当前范围可排名 ${ranked.availableCount.toLocaleString()} 个${featureLabel}`,
        ({
          boxplot: '按当前样本范围的平均丰度排名，包含零值。',
          top_n_abundance: '按所选系列的平均丰度之和排名。',
          ko_contribution: '按所选系列的相对贡献之和排名，累计覆盖率以排名集合计算。',
          heatmap: `${ranked.unpaged ? '整批' : '每批'}按当前规则排序或聚类。统计检验与 FDR 校正使用完整检验范围。`,
          differential_ko: '按两组的效应量排名交替选取，某组用尽后继续展示另一组。',
          detection: '按检出率差排名。对象池与后续分页可在图表内查看。',
        })[projection.kind]],
    };
  }
  if (projection.kind === 'top_n_abundance' && selection) {
    return { headline: [selectionSummary], details: [`来源 ${projection.sourceFeatureCount} 个${featureLabel}`, ...selectionDetails] };
  }
  if (projection.kind === 'mag_distribution') {
    return {
      headline: [`当前选中 ${projection.returnedFeatureCount} 个 MAG`],
      details: ['每个散点代表一个样本的丰度'],
    };
  }
  if (projection.kind === 'ko_contribution') {
    const series = Array.isArray(data.payload?.series) ? data.payload.series : [];
    const coverage = projection.coverageBySeries || {};
    return {
      headline: [`展示共享排名前 ${projection.returnedFeatureCount}/${projection.sourceFeatureCount} 个 KO`],
      details: [
        `${projection.truncatedFeatureCount || 0} 个 KO 未进入当前图，且未合并为 Other`,
        ...series.map(item => `${item.label} 累计覆盖 ${formatPercent(coverage[item.key])}`),
        '各样本先进行总和标准化，再计算组均值',
      ],
    };
  }
  if (projection.projectionUnit === 'taxonomy_nodes') {
    return {
      headline: [`展示 ${projection.displayedNodeCount || 0} 个分类层级节点`],
      details: [`来源 ${projection.sourceFeatureCount} 个${featureLabel}`, projection.mergedCategoryCount > 0
        ? `聚合 ${projection.mergedCategoryCount} 个长尾分类`
        : '未聚合分类'],
    };
  }
  if (projection.projectionUnit === 'categories') {
    return {
      headline: [`展示 ${projection.displayedCategoryCount || 0} 类`],
      details: [
        `来源 ${projection.sourceFeatureCount} 个${featureLabel}，汇总为 ${projection.sourceCategoryCount || 0} 个类别`,
        projection.mergedFeatureCount > 0 ? `主动合并 ${projection.mergedFeatureCount} 类` : '当前类别完整展示',
        '逐样本汇总后求组算术均值，保留原始合计。',
      ],
    };
  }
  if (projection.kind === 'pca') {
    const selection = projection.featureSelection?.method === PCA_FEATURE_SELECTION_METHOD
      ? '按样本闭合后的平均相对丰度排序选取'
      : projection.featureSelection?.preset === 'unfiltered' ? '全部可用物种保留' : '按相对丰度与样本比例筛选';
    const variance = Array.isArray(payload.variance) ? payload.variance : [];
    const axisSummary = variance.length >= 2
      ? `PC1 ${formatPercent(variance[0])}，PC2 ${formatPercent(variance[1])}，前两轴合计 ${formatPercent(Number(variance[0]) + Number(variance[1]))}`
      : null;
    const samplePointCount = projection.samplePointCount;
    const points = `绘制 ${samplePointCount ?? projection.sampleCount} 个样本点`;
    return {
      headline: [samplePointCount === 0
        ? projection.projectionStatus === 'not_interpretable_no_between_sample_variation'
          ? '当前样本组成没有可解释的样本间变异，PCA 未计算'
          : '无样本进入当前投影'
        : axisSummary || points],
      details: [
        `${selection} ${projection.returnedFeatureCount}/${projection.sourceFeatureCount} 个${featureLabel}`,
        ...(axisSummary && samplePointCount !== 0 ? [points] : []),
        '所选子组成再次闭合、乘法零值替换并 CLR 变换',
      ],
    };
  }
  if (projection.kind === 'pcoa') {
    const selection = projection.featureSelection || {};
    const status = projection.inference?.permanovaStatus;
    const retainedMass = projection.retainedMass || selection.retainedMass || {};
    const headline = [projection.samplePointCount === 0
      ? '无样本进入当前 Bray-Curtis 投影'
      : `绘制 ${projection.samplePointCount ?? projection.sampleCount} 个样本点`];
    const messages = [
      `无标签过滤保留 ${projection.returnedFeatureCount}/${projection.sourceFeatureCount} 个${featureLabel}`,
      selection.preset === 'top_n' ? `高丰度 Top ${selection.requestedTopN} 子集探索` : selection.preset === 'unfiltered'
        ? `未启用稀有${featureLabel}过滤`
        : `相对丰度 ≥ ${formatPercent(selection.minimumRelativeAbundance)}，检出率 ≥ ${formatPercent(selection.minimumPrevalence)}`,
      `过滤前后均按样本总和闭合；平均保留质量 ${formatPercent(retainedMass.mean)}`,
      '用同一 Bray-Curtis 距离矩阵绘制样本点',
    ];
    if (status === 'computed_exploratory_unadjusted') {
      const permanova = payload.permanova;
      const permdisp = payload.permdisp;
      messages.push(permanova
        ? `探索性未校正 PERMANOVA R²=${formatNumber(permanova.r2)}，F=${formatNumber(permanova.fStat)}，p=${formatNumber(permanova.pValue)}，置换 ${permanova.nPerm} 次`
        : '已计算探索性未校正 PERMANOVA');
      const permdispStatus = projection.inference?.permdispStatus;
      if (permdisp?.interpretable === false || permdispStatus?.startsWith('not_interpretable')) {
        headline.push('负轴校正后的组内离散距离退化，PERMDISP 不具备可解释性');
      } else if (permdisp) {
        messages.push(`PERMDISP（正/负轴校正）F=${formatNumber(permdisp.fStat)}，p=${formatNumber(permdisp.pValue)}，有效置换 ${permdisp.nPerm} 次`);
        if (Number(permdisp.clippedDistanceCount || 0) > 0) {
          messages.push(`负轴校正后有 ${permdisp.clippedDistanceCount} 个样本距离被截断为 0`);
        }
      } else {
        messages.push('PERMDISP 结果暂不可用');
      }
    } else if (status === 'not_interpretable_degenerate_within_group_variation') {
      headline.push('组内距离方差为零，PERMANOVA 的 pseudo-F 与置换 p 值不可解释');
    } else if (status === 'not_interpretable_no_between_sample_distance_variation') {
      headline.push('所有样本间距离均为零，PERMANOVA 的 pseudo-F 与置换 p 值不可解释');
    } else if (status === 'not_applicable_single_group') {
      headline.push('当前为单组排序探索，不进行组间检验');
    } else if (status === 'not_applicable_minimum_group_size') {
      headline.push('组内样本量不足，不进行组间检验');
    } else {
      headline.push('当前数据不足，不进行组间检验');
    }
    const negativeCount = Number(payload.eigenDiagnostics?.negativeEigenvalueCount || 0);
    if (negativeCount > 0) {
      const diagnostics = payload.eigenDiagnostics || {};
      const ratio = Number(diagnostics.largestNegativeEigenvalueAbsoluteRatio || 0);
      if (diagnostics.interpretationStatus === 'caution_negative_eigenvalues') {
        headline.push(`存在 ${negativeCount} 个负特征值（最大为最大正特征值的 ${formatPercent(ratio)}），排序解释应谨慎`);
      } else {
        messages.push(`存在 ${negativeCount} 个负特征值，坐标轴解释率按正特征值计算`);
      }
    }
    return { headline, details: messages };
  }
  if (projection.kind === 'heatmap') {
    const parameters = projection.parameters || {};
    const exploratory = payload.display?.viewMode === 'exploratory';
    return {
      headline: [selectionSummary || (exploratory
        ? `探索性展示 ${projection.returnedFeatureCount || 0} 个，未按显著性筛选`
        : `展示排名前 ${projection.returnedFeatureCount || 0} 个`)],
      details: [
        `来源 ${projection.sourceFeatureCount} 个${featureLabel}`,
        exploratory ? `当前统计条件同时通过 ${payload.summary?.bothPassCount || 0} 个`
          : `筛得 ${projection.eligibleFeatureCount || 0} 个满足 q < ${parameters.qValueMax} 且 |log2FC| > ${parameters.log2FcMinAbs} 的候选`,
        ...selectionDetails,
      ],
    };
  }
  if (projection.kind === 'detection') {
    return {
      headline: [`按 AD/NC 检出率差值展示前 ${projection.returnedFeatureCount || 0} 个`],
      details: [
        `来源 ${projection.sourceFeatureCount} 个${featureLabel}`,
        `检出 ${projection.eligibleFeatureCount || 0} 个丰度 > 0 的${featureLabel}`,
      ],
    };
  }
  if (projection.kind === 'differential_ko') {
    const parameters = projection.parameters || {};
    return {
      headline: [selectionSummary || `按组间效应平衡展示 ${projection.returnedFeatureCount || 0} 个`],
      details: [
        `${projection.testedFeatureCount || 0} 个 KO 通过最低检出比例 ${parameters.prevalenceMin} 并进入检验`,
        `${projection.eligibleFeatureCount || 0} 个满足 BH-FDR q < ${parameters.qValueMax}`,
        ...selectionDetails,
      ],
    };
  }
  return {
    headline: [`展示 ${projection.returnedFeatureCount}/${projection.sourceFeatureCount} 个${featureLabel}`],
    details: [projection.truncatedFeatureCount > 0
      ? `${projection.truncatedFeatureCount} 个未进入当前浏览器投影，完整结果仍保留在后端`
      : '当前范围完整展示'],
  };
}

function formatPercent(value) {
  return value == null || !Number.isFinite(Number(value)) ? '—' : `${(Number(value) * 100).toFixed(2)}%`;
}

function formatNumber(value) {
  const number = Number(value);
  return value != null && Number.isFinite(number) ? number.toFixed(4) : '-';
}

export default function ProjectionDisclosure({ data, pendingScope, fetching = false, dataSemantics = null, summary, children }) {
  const projection = data?.projection;
  if (!projection && !pendingScope) return null;
  const scope = projection ? data.scope : pendingScope;
  const scopeLabel = scope?.mode === 'group'
    ? `${scope.groups?.[0] || ''} 组`
    : scope?.mode === 'sample'
      ? scope.sampleCodes?.[0] || SCOPE_LABELS.sample
      : SCOPE_LABELS[scope?.mode] || '当前范围';

  const { headline, details } = projection ? projectionSummary(data) : { headline: [], details: [] };
  const semantics = data?.dataSemantics || dataSemantics;
  const singleMag = projection?.kind === 'mag_distribution';
  return (
    <ChartContextBar className="projection-disclosure" summary={<>
      <span className="projection-disclosure__scope">{singleMag ? `样本范围：${scope?.mode === 'subset' ? '当前筛选样本' : scopeLabel}` : scopeLabel}</span>
      <span>{!projection ? '等待展示结果' : singleMag
        ? `样本数：${projection.sampleCount}（AD ${projection.groupCounts?.AD ?? 0} · NC ${projection.groupCounts?.NC ?? 0}）`
        : `基于 ${projection.sampleCount} 个样本`}</span>
      {headline.map(message => <span key={message}>{message}</span>)}
      {summary}
      {projection && fetching ? <span className="projection-disclosure__updating">正在更新</span> : null}
    </>}>
      <ul>
        <li>{projection || semantics
          ? <DatasetSemanticsNotice abundanceScale={semantics?.abundanceScale} normalization={semantics?.normalization} />
          : '正在读取数据口径…'}</li>
        {details.map(message => <li key={message}>{message}</li>)}
      </ul>
      {children}
    </ChartContextBar>
  );
}
