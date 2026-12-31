import ChartPreview from '../../shared/charts/frame/ChartPreview';
import { MAG_TIER_COLORS } from './jointMagEvidencePlots';

const [neutral, teal, darkTeal, ochre] = MAG_TIER_COLORS;

function UnitRows() {
  return <ChartPreview>
    <path stroke="currentColor" opacity=".2" d="M24 37H296M24 72H296" />
    {[[7, 21, ochre], [19, 54, darkTeal], [37, 89, teal]].map(([size, y, color]) => (
      <g key={size} fill={color}>{Array.from({ length: size }, (_, index) => (
        <circle key={index} cx={32 + 12.2 * (index % 22)} cy={y + Math.floor(index / 22) * 15} r="4.2" />
      ))}</g>
    ))}
  </ChartPreview>;
}

function Composition() {
  return <ChartPreview guides="columns">
    {[[108,211,269],[167,254,282],[221,268,295],[98,178,237],[184,275,295]].map((cuts, i) => (
      <g key={i} transform={`translate(0 ${15 + i * 22})`}>
        {[...cuts,296].map((end, j) => {
          const start = cuts[j - 1] || 24;
          return end - start > 1 && <rect key={j} x={start} width={end - start - 1} height="14" rx="1.5"
            fill={MAG_TIER_COLORS[j]} />;
        })}
      </g>
    ))}
  </ChartPreview>;
}

function Quality() {
  const dots = [[38,48],[62,92],[84,66],[106,36],[131,77],[158,54],[166,96],[185,72],[191,52],[210,91],
    [218,64],[224,45],[226,102],[234,78],[245,94],[251,30],[253,56],[261,107],[265,86],[271,70],[281,94],[286,104]];
  return <ChartPreview guides="rows">
    <path d="M24 14V118" stroke="currentColor" opacity=".38" />
    {dots.map(([x,y], i) => <circle key={x} cx={x} cy={y} r={i % 3 ? 4 : 5} fill={i % 3 ? teal : darkTeal} fillOpacity=".85" />)}
    {[[77,25],[149,89],[202,27],[252,77]].map(([x,y]) => (
      <path key={x} d={`M${x} ${y - 6}l6 6-6 6-6-6z`} fill={ochre} />
    ))}
  </ChartPreview>;
}

function Table() {
  return <ChartPreview>
    <rect x="24" y="13" width="272" height="106" rx="5" fill="white" stroke={neutral} />
    <path d="M24 18q0-5 5-5h262q5 0 5 5v17H24Z" fill={darkTeal} />
    <path d="M24 56H296M24 77H296M24 98H296M119 35V119M185 35V119M242 35V119" stroke={neutral} strokeOpacity=".72" />
    {[37,130,196,254].map((x, i) => <rect key={x} x={x} y="22" width={[49,34,20,24][i]} height="4" rx="2" fill="white" />)}
    {[58,43,67,52].map((width,i) => (
      <g key={i} transform={`translate(0 ${45 + i * 21})`}>
        <rect x="37" y="-2" width={width} height="4" rx="2" fill={darkTeal} opacity=".77" />
        <rect x="130" y="-2" width={width * .58} height="4" rx="2" fill={neutral} />
        <rect x="196" y="-3" width="35" height="6" rx="3" fill={neutral} opacity=".5" />
        <rect x="196" y="-3" width={[27,18,32,24][i]} height="6" rx="3" fill={teal} />
        <circle cx="257" r="3" fill={i === 1 ? ochre : teal} />
        <rect x="265" y="-2" width="19" height="4" rx="2" fill={neutral} />
      </g>
    ))}
  </ChartPreview>;
}

export default function MagEvidencePreview({ view }) {
  switch (view) {
    case 'units': return <UnitRows />;
    case 'phylum': return <Composition />;
    case 'quality': return <Quality />;
    case 'chart':
      return <ChartPreview guides="columns">
        {[246,198,152,152,102,60].map((width, i) => (
          <rect key={i} x="24" y={15 + i * 18} width={width} height="11" rx="3"
            fill={darkTeal} fillOpacity={1 - i * .09} />
        ))}
      </ChartPreview>;
    case 'table': return <Table />;
    default: return null;
  }
}
