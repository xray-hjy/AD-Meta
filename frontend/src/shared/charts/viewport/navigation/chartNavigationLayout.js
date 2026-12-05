export const CHART_NAVIGATION_GAP = 16;
export const CHART_NAVIGATION_PANEL_HEIGHT = 214;
export const CHART_NAVIGATION_MIN_PLOT_WIDTH = 380;

export function chartNavigationLayout({ width, left = 0, right = 0, minPlotWidth = CHART_NAVIGATION_MIN_PLOT_WIDTH }) {
  const availableWidth = Math.max(0, width - left - right);
  const panelWidth = Math.max(184, Math.min(304, Math.round(availableWidth * .27)));
  const sideWidth = panelWidth + CHART_NAVIGATION_GAP;
  const fitsBesidePlot = availableWidth - sideWidth >= minPlotWidth;
  return {
    panelWidth,
    placement: fitsBesidePlot ? 'side' : 'bottom',
    reserveRight: fitsBesidePlot ? sideWidth : 0,
  };
}
