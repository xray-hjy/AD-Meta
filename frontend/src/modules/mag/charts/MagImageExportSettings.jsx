import ChartImageExportSettings from '../../../shared/charts/export/ChartImageExportSettings';
import '../../../shared/charts/export/chart-export-menu.css';

export default function MagImageExportSettings(props) {
  return <ChartImageExportSettings {...props} storageKey="admeta:mag:bar-export-defaults:v1" />;
}
