import { createPortal } from 'react-dom';
import ChartNavigationDock from './navigation/ChartNavigationDock';
import ChartZoomControls from './ChartZoomControls';

export default function ChartViewportControls({ zoom, navigation, toolbarTarget, leadingControls, children }) {
  const toolbar = zoom && <ChartZoomControls {...zoom} />;
  const inlineToolbar = toolbarTarget ? null : toolbar;
  return <>
    {toolbarTarget && toolbar && createPortal(toolbar, toolbarTarget)}
    {(leadingControls || inlineToolbar) && <div className={`chart-zoom-toolbar-row${leadingControls ? ' chart-zoom-toolbar-row--with-leading' : ''}`}>
      {leadingControls && <div className="chart-zoom-toolbar-row__leading">{leadingControls}</div>}
      {inlineToolbar}
    </div>}
    {children(navigation ? <ChartNavigationDock zoom={zoom} {...navigation} /> : null)}
  </>;
}
