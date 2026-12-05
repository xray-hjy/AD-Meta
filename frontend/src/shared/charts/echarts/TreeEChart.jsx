import { TreeChart } from 'echarts/charts';
import { TitleComponent, ToolboxComponent, TooltipComponent } from 'echarts/components';
import EChartBase, { echarts } from './EChartBase';

echarts.use([TreeChart, TitleComponent, ToolboxComponent, TooltipComponent]);

export default EChartBase;
