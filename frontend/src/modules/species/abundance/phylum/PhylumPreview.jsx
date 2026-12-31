import ChartPreview from '../../../../shared/charts/frame/ChartPreview';

const blue = '#366ad9';
const coral = '#ee8065';
const layers = [blue, '#5bb0db', '#29afaa', '#f2bb59', coral];
const intensity = ['#e0eff9', '#b6e5ee', '#7bd2dd', '#39bbbf', '#339bc0', '#3377bc', '#30549c'];
const cells = [
  '0123442110125564', '3345564212343210', '0222342101245565',
  '6543210013454321', '4565321234553221', '1221014564321023',
];

function Composition({ samples }) {
  const columns = samples
    ? [[32,50,66,84],[24,39,60,91],[38,60,76,87],[45,61,82,93],[54,67,79,92],[26,38,65,82],[36,48,68,85],
       [21,44,81,92],[34,52,73,84],[30,45,61,76],[20,37,65,88],[29,49,77,90],[40,56,66,89],[48,69,81,96]]
    : [[38,57,76,91], [23,42,74,86]];
  return <ChartPreview guides="rows">{columns.map((breaks, i) => (
    <g key={i} transform={`translate(${samples ? 29 + i * 19 : 66 + i * 120} 118) scale(1 -1)`}>
      {[...breaks, 104].map((top, j) => {
        const bottom = breaks[j - 1] || 0;
        return <rect key={j} y={bottom} width={samples ? 15 : 68} height={top - bottom - 1}
          rx={samples ? 1 : 2} fill={layers[j]} />;
      })}
    </g>
  ))}</ChartPreview>;
}

function Box({ x, color, low, high, top, median, bottom }) {
  return <g transform={`translate(${x} 0)`} stroke={color} strokeWidth="1.6" strokeLinecap="round">
    <path d={`M-10 ${high}h20M0 ${high}V${top}M0 ${bottom}V${low}M-10 ${low}h20`} />
    <rect x="-25" y={top} width="50" height={bottom - top} rx="2" fill={color} fillOpacity=".22" />
    <path d={`M-25 ${median}h50`} strokeWidth="2.5" />
    <circle cy={high - 12} r="2.7" />
  </g>;
}

export default function PhylumPreview({ view }) {
  switch (view) {
    case 'grouped':
      return <ChartPreview guides="columns">
        {[[231,181],[127,167],[196,220],[95,62]].map(([first, second], i) => (
          <g key={i} transform={`translate(24 ${17 + i * 27})`}>
            <rect width={first} height="8" rx="2.5" fill={blue} />
            <rect y="10" width={second} height="8" rx="2.5" fill={coral} />
          </g>
        ))}
      </ChartPreview>;
    case 'stacked':
    case 'samples':
      return <Composition samples={view === 'samples'} />;
    case 'heatmap':
      return <ChartPreview>{cells.map((row, y) => [...row].map((value, x) => (
        <rect key={x} x={24 + x * 17} y={15 + y * 17} width="15.6" height="15.6" rx="2.5" fill={intensity[value]} />
      )))}</ChartPreview>;
    case 'box':
      return <ChartPreview guides="rows">
        <Box x={98} color={blue} low={107} high={28} top={44} median={59} bottom={76} />
        <Box x={222} color={coral} low={113} high={45} top={64} median={83} bottom={95} />
      </ChartPreview>;
    case 'difference':
      return <ChartPreview>
        <path stroke="currentColor" opacity=".5" d="M160 10V122" strokeDasharray="3 3" />
        {[108,-76,49,-32,-96,72].map((delta, i) => {
          const color = delta > 0 ? blue : coral;
          return <g key={delta} transform={`translate(160 ${18 + i * 19.2})`}>
            <path d="M-136 0H136" stroke="currentColor" opacity=".13" />
            <path d={`M0 0h${delta}`} stroke={color} strokeWidth="2" opacity=".64" />
            <circle cx={delta} r="5" fill={color} />
          </g>;
        })}
      </ChartPreview>;
    default: return null;
  }
}
