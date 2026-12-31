// Illustrations only. The same plot bounds keep axes and marks aligned across a row.
export default function ChartPreview({ guides, children }) {
  return <svg viewBox="0 0 320 132" fill="none" aria-hidden="true" focusable="false">
    {guides && <g stroke="currentColor" strokeWidth=".8">
      <path opacity=".17" strokeDasharray="2.5 3" d={guides === 'rows'
        ? 'M24 14H296M24 40H296M24 66H296M24 92H296'
        : 'M92 14V118M160 14V118M228 14V118M296 14V118'} />
      <path opacity=".38" d={guides === 'rows' ? 'M24 118H296' : 'M24 14V118'} />
    </g>}
    {children}
  </svg>;
}
