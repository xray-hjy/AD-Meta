import ChartExportMenu from './ChartExportMenu';

export default function ChartDataDownloads({ label = '下载数据', actions, description }) {
  return <ChartExportMenu action={{ label, text: label, dialogTitle: label }} renderSettings={close => <>
    <div className="chart-data-downloads">
      {actions.map(action => action.href && !action.disabled
        ? <a key={action.label} href={action.href} download={action.download} className="analysis-button" onClick={close}>{action.label}</a>
        : <button key={action.label} type="button" className="analysis-button" disabled={action.disabled}
          onClick={() => { action.onClick?.(); close(); }}>{action.label}</button>)}
    </div>
    {description && <p>{description}</p>}
  </>} />;
}
