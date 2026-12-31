import ResultAction from '../../data-display/ResultAction';
import ChartSupplement from './ChartSupplement';

// Keep the table's controls with its rows, even when the plot is folded.
export default function ChartTableAction({ controls, actions, children, ...props }) {
  return <ChartSupplement>
    <ResultAction {...props} className="result-section--table result-dialog__table">
      {(controls || actions) && <div className="result-section__actions result-dialog__tools">{controls}{actions}</div>}
      {children}
    </ResultAction>
  </ChartSupplement>;
}
