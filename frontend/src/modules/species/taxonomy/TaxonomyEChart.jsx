import { forwardRef } from 'react';
import { SankeyChart, SunburstChart, TreemapChart } from 'echarts/charts';
import { GraphicComponent, TitleComponent, ToolboxComponent, TooltipComponent } from 'echarts/components';
import { LabelLayout, UniversalTransition } from 'echarts/features';
import { SVGRenderer } from 'echarts/renderers';
import EChartBase, { echarts } from '../../../shared/charts/echarts/EChartBase';
import '../../../shared/charts/echarts/TreeEChart';
import { layoutTaxonomySankey } from './taxonomySankeyLayout';

echarts.use([
  LabelLayout,
  GraphicComponent,
  SankeyChart,
  SVGRenderer,
  SunburstChart,
  TitleComponent,
  ToolboxComponent,
  TooltipComponent,
  TreemapChart,
  UniversalTransition,
]);
echarts.registerLayout(echarts.PRIORITY.VISUAL.LAYOUT + 1, layoutTaxonomySankey);

const TaxonomyEChart = forwardRef(function TaxonomyEChart(props, ref) {
  return <EChartBase ref={ref} {...props} showDataTable={false} />;
});

export default TaxonomyEChart;
