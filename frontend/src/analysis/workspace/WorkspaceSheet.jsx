import { useState } from 'react';
import ComparisonHeader from '../abundance/SpeciesAbundanceHeader';
import { WorkspaceSlots } from '../../shared/charts/frame/WorkspaceSlots';

// Keep source and sample filters mounted across chart changes. The active
// chart supplies its own tools, title and selection controls to this header.
export default function WorkspaceSheet({ source, scope, meta, description, children }) {
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const [title, setTitle] = useState(null);
  const [tools, setTools] = useState(null);
  const [style, setStyle] = useState(null);
  const [filters, setFilters] = useState(null);
  const [filterRow, setFilterRow] = useState(null);
  const [summary, setSummary] = useState(null);
  const [pool, setPool] = useState(null);
  const [footer, setFooter] = useState(null);
  return <section className="chart-frame chart-frame--document chart-frame--sectioned chart-frame--compact workspace-sheet">
    <ComparisonHeader title={<span ref={setTitle} />} source={source}
      description={description} descriptionOpen={descriptionOpen} onDescriptionChange={setDescriptionOpen}
      styleSlot={<div className="chart-frame__style-slot" ref={setStyle} />}
      actions={<div className="sheet-tools" ref={setTools} />}
      controls={scope} filterRowRef={setFilterRow} chartControls={<div className="sheet-filters" ref={setFilters} />}
      disclosure={<>{meta}<div className="sheet-summary" ref={setSummary} /><div className="sheet-pool" ref={setPool} /></>} />
    <WorkspaceSlots.Provider value={{ title, tools, style, filters, filterRow, summary, pool, footer }}>
      <div className="workspace-sheet__main">
        {children}
        <div className="workspace-sheet__footer" ref={setFooter} />
      </div>
    </WorkspaceSlots.Provider>
  </section>;
}
