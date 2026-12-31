import { useEffect, useMemo, useRef, useState } from 'react';
import { useSidebar } from '../../shared/layout/SidebarContext';
import { ReferenceLink } from '../evidence-links/EvidenceLink';
import { getNavigationSections } from '../catalog/analysisDomains';

function groupCharts(charts) {
  const groups = [];
  const groupIndex = new Map();

  charts.forEach(chart => {
    if (!chart.group) {
      groups.push({ type: 'item', chart });
      return;
    }

    const key = chart.group.key;
    if (!groupIndex.has(key)) {
      groupIndex.set(key, groups.length);
      groups.push({
        type: 'group',
        key,
        label: chart.group.label,
        subtitle: chart.group.subtitle,
        children: [],
      });
    }

    groups[groupIndex.get(key)].children.push(chart);
  });

  return groups;
}

function sectionEntries(groupedCharts, section) {
  return groupedCharts.filter(entry => {
    const key = entry.type === 'group' ? entry.key : entry.chart.key;
    return section.charts.includes(key);
  });
}

function chartStatusLabel(chart) {
  return chart.status === 'planned' ? '规划中' : '';
}

function chartIsDisabled(chart) {
  return chart.status === 'planned' || chart.disabled === true;
}

function groupIsActive(group, activeChart) {
  return group.key === activeChart || group.children.some(child => child.key === activeChart);
}

function ChartLabel({ chart }) {
  const status = chartStatusLabel(chart);
  return (
    <span className="nav-item-label">
      {chart.label}
      {status ? <span className="nav-item-status">{status}</span> : null}
    </span>
  );
}

export default function ChartNav({ charts, activeChart, featureKind, onChange, onPrefetch }) {
  const sidebar = useSidebar();
  const nav = useRef(null);
  const pending = useRef();
  const prefetch = useRef(onPrefetch);
  const groupedCharts = useMemo(() => groupCharts(charts), [charts]);
  const navigationSections = useMemo(() => getNavigationSections(featureKind), [featureKind]);
  const activeGroup = groupedCharts.find(group =>
    group.type === 'group' && groupIsActive(group, activeChart)
  );
  const [expandedGroups, setExpandedGroups] = useState(() => new Set(activeGroup ? [activeGroup.key] : []));

  const activeGroupKey = activeGroup?.key;
  useEffect(() => {
    if (!activeGroupKey) return;
    setExpandedGroups(current => {
      if (current.has(activeGroupKey)) return current;
      const next = new Set(current);
      next.add(activeGroupKey);
      return next;
    });
  }, [activeGroupKey, activeChart]);

  const activeGroupOpen = expandedGroups.has(activeGroupKey);
  useEffect(() => {
    if (!sidebar || sidebar.collapsed || sidebar.mobile) return;
    const current = nav.current.querySelector('[aria-current="page"]');
    const container = nav.current.closest('.sidebar');
    if (!current || !container) return;
    const { top, bottom } = current.getBoundingClientRect();
    const bounds = container.getBoundingClientRect();
    if (top < bounds.top) container.scrollTop += top - bounds.top - 8;
    else if (bottom > bounds.bottom) container.scrollTop += bottom - bounds.bottom + 8;
  }, [activeChart, activeGroupOpen, sidebar]);

  useEffect(() => { prefetch.current = onPrefetch; }, [onPrefetch]);
  useEffect(() => () => clearTimeout(pending.current), [featureKind, activeChart]);

  function chartEvents(key) {
    const cancel = () => clearTimeout(pending.current);
    return {
      onClick() {
        cancel();
        sidebar?.showResults(sidebar.mobile || activeChart === key);
        onChange(key);
      },
      onMouseEnter() {
        cancel();
        if (onPrefetch && !navigator.connection?.saveData) {
          pending.current = setTimeout(() => prefetch.current?.(key), 120);
        }
      },
      onMouseLeave: cancel,
      onFocus() {
        cancel();
        if (!navigator.connection?.saveData) onPrefetch?.(key);
      },
    };
  }

  function toggleGroup(key) {
    setExpandedGroups(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function renderEntry(entry) {
    if (entry.type === 'item') {
      const { chart } = entry;
      const disabled = chartIsDisabled(chart);
      return (
        <button
          key={chart.key}
          type="button"
          className={`nav-item ${activeChart === chart.key ? 'nav-item--active' : ''} ${disabled ? 'nav-item--disabled' : ''}`}
          disabled={disabled}
          aria-disabled={disabled}
          aria-current={activeChart === chart.key ? 'page' : undefined}
          title={disabled ? chart.requirement || `${chart.label}：规划中` : undefined}
          {...chartEvents(chart.key)}
        >
          <ChartLabel chart={chart} />
          <span className="nav-item-hint">{chartIsDisabled(chart) && chart.requirement ? chart.requirement : chart.subtitle}</span>
        </button>
      );
    }

    const expanded = expandedGroups.has(entry.key);
    const groupActive = groupIsActive(entry, activeChart);

    return (
      <div className="nav-group" key={entry.key}>
        <button
          type="button"
          className={`nav-item nav-item--group ${groupActive ? 'nav-item--group-active' : ''}`}
          aria-expanded={expanded}
          onClick={() => toggleGroup(entry.key)}
        >
          <span className="nav-item-label">{entry.label}</span>
          <span className="nav-item-hint">{entry.subtitle}</span>
        </button>

        {expanded ? (
          <div className="nav-sublist">
            {entry.children.map(chart => (
              <button
                key={chart.key}
                type="button"
                className={`nav-item nav-item--child ${activeChart === chart.key ? 'nav-item--active' : ''} ${chartIsDisabled(chart) ? 'nav-item--disabled' : ''}`}
                disabled={chartIsDisabled(chart)}
                aria-disabled={chartIsDisabled(chart)}
                aria-current={activeChart === chart.key ? 'page' : undefined}
                title={chartIsDisabled(chart) ? chart.requirement || `${chart.label}：规划中` : undefined}
                {...chartEvents(chart.key)}
              >
                <ChartLabel chart={chart} />
                <span className="nav-item-hint">{chartIsDisabled(chart) && chart.requirement ? chart.requirement : chart.subtitle}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <nav className="nav-list" ref={nav} aria-label="图表导航">
      {navigationSections.map(section => {
        const entries = sectionEntries(groupedCharts, section);
        if (entries.length === 0) return null;
        return (
          <section className="analysis-nav-section" key={section.key}>
            <h4 className="analysis-nav-section__title">{section.label}</h4>
            <div className="analysis-nav-section__items">
              {entries.map(renderEntry)}
            </div>
          </section>
        );
      })}
      {featureKind === 'ko' && (
        <section className="analysis-nav-section">
          <h4 className="analysis-nav-section__title">参考资源</h4>
          <ReferenceLink className="nav-item" section="genera">
            <span className="nav-item-label">GMrepo 参考菌属</span>
          </ReferenceLink>
        </section>
      )}
    </nav>
  );
}
