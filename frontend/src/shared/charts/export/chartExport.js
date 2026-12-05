import * as echarts from 'echarts/core';
import { createChartArchive, dataUrlBytes } from './chartExportArchive';
import { exportPixelRatio } from './imageExportSize';
import { downloadBlob, triggerDownload } from '../../lib/download';

export { triggerDownload } from '../../lib/download';

const DOWNLOAD_ICON = 'path://M3 19h18v2H3v-2zm8-18h2v11.17l3.59-3.58L18 10l-6 6-6-6 1.41-1.41L11 12.17V1z';

function cloneOption(value) {
  if (Array.isArray(value)) return value.map(cloneOption);
  if (!value || typeof value !== 'object') return value;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cloneOption(item)]));
}

function asList(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function withoutTransientInteraction(option, { fullDataZoom = false, backgroundColor = '#ffffff' } = {}) {
  const exported = cloneOption(option || {});
  exported.animation = false;
  exported.stateAnimation = { duration: 0 };
  exported.backgroundColor = backgroundColor;

  if (exported.toolbox) {
    exported.toolbox = asList(exported.toolbox).map(item => ({ ...item, show: false }));
  }
  if (exported.tooltip) {
    exported.tooltip = asList(exported.tooltip).map(item => ({ ...item, show: false }));
  }
  if (exported.axisPointer) {
    exported.axisPointer = asList(exported.axisPointer).map(item => ({ ...item, show: false }));
  }
  if (exported.brush) {
    exported.brush = asList(exported.brush).map(item => ({ ...item, toolbox: [] }));
  }
  if (exported.dataZoom) {
    exported.dataZoom = asList(exported.dataZoom).map(item => {
      const next = {
        ...item,
        show: false,
        showDetail: false,
        brushSelect: false,
        disabled: true,
      };
      if (fullDataZoom) {
        next.start = 0;
        next.end = 100;
        delete next.startValue;
        delete next.endValue;
      }
      return next;
    });
  }
  if (exported.visualMap) {
    exported.visualMap = asList(exported.visualMap).map(item => ({
      ...item,
      calculable: false,
      hoverLink: false,
    }));
  }
  if (exported.series) {
    exported.series = asList(exported.series).map(series => ({
      ...series,
      selectedMode: false,
    }));
  }
  return exported;
}

function resolveChart(chartRefOrInstance) {
  const value = chartRefOrInstance?.current ?? chartRefOrInstance;
  return value?.getEchartsInstance?.() ?? value ?? null;
}

function safeFileName(value) {
  return String(value || 'admeta-chart')
    .replace(/\.[a-z0-9]+$/i, '')
    .split('')
    .map(character => character.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(character) ? '-' : character)
    .join('')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'admeta-chart';
}

function dateStamp() {
  const date = new Date();
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

function categoryCount(option) {
  const axes = asList(option?.xAxis);
  return Math.max(0, ...axes.map(axis => Array.isArray(axis?.data) ? axis.data.length : 0));
}

function exportSize(chart, option, config) {
  const currentWidth = Math.max(640, chart.getWidth?.() || 0);
  const currentHeight = Math.max(420, chart.getHeight?.() || 0);
  const count = categoryCount(option);
  const widthPerCategory = Number(config.widthPerCategory) || 0;
  const calculatedWidth = widthPerCategory && count
    ? count * widthPerCategory + (Number(config.horizontalPadding) || 180)
    : currentWidth;
  return {
    width: Math.min(Number(config.maxWidth) || 12000, Math.max(currentWidth, calculatedWidth, Number(config.minWidth) || 0)),
    height: Math.min(Number(config.maxHeight) || Infinity, Math.max(currentHeight, Number(config.minHeight) || 0)),
  };
}

export function applyChartExportSettings(config, { format, width, height, pixelRatio, sizeMode }) {
  const dimensions = { minWidth: width, maxWidth: width, minHeight: height, maxHeight: height };
  return {
    ...config, ...dimensions, format, pixelRatio,
    ...(config.pages?.length ? { pages: config.pages.map(page => ({
      ...page, ...(sizeMode === 'auto' ? {} : dimensions), format, pixelRatio,
    })) } : {}),
  };
}

function withExportGrid(option, gridOverrides) {
  if (!gridOverrides || !option?.grid) return option;
  const grid = asList(option.grid).map(item => ({ ...item, ...gridOverrides }));
  return {
    ...option,
    grid: Array.isArray(option.grid) ? grid : grid[0],
  };
}

function waitForChart(chart) {
  return new Promise(resolve => {
    let completed = false;
    const finish = () => {
      if (completed) return;
      completed = true;
      chart.off?.('finished', finish);
      resolve();
    };
    chart.on?.('finished', finish);
    requestAnimationFrame(() => requestAnimationFrame(finish));
  });
}

function rasterizeSvg(url, size, pixelRatio, backgroundColor = '#ffffff') {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onerror = () => reject(new Error('Unable to rasterize the SVG export'));
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(size.width * pixelRatio));
        canvas.height = Math.max(1, Math.floor(size.height * pixelRatio));
        const context = canvas.getContext('2d');
        if (!context) throw new Error('PNG canvas is unavailable');
        context.fillStyle = backgroundColor;
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      } catch (error) { reject(error); }
    };
    image.src = url;
  });
}

export async function exportSvgElement(svg, fileName, { width, height, format, pixelRatio }) {
  if (!svg) return false;
  const clone = svg.cloneNode(true);
  clone.setAttribute('width', width);
  clone.setAttribute('height', height);
  clone.style.backgroundColor = '#fff';
  const xml = new XMLSerializer().serializeToString(clone);
  const source = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  const size = { width, height };
  const url = format === 'png' ? await rasterizeSvg(source, size, exportPixelRatio(size, pixelRatio)) : source;
  triggerDownload(url, `${safeFileName(fileName)}.${format === 'png' ? 'png' : 'svg'}`);
  return true;
}

async function renderExport(chartRefOrInstance, config = {}) {
  const sourceChart = resolveChart(chartRefOrInstance);
  if (!sourceChart || typeof document === 'undefined') return false;

  const format = config.format === 'png' ? 'png' : 'svg';
  const backgroundColor = config.backgroundColor ?? '#ffffff';
  const sourceOption = sourceChart.getOption?.() || {};
  const sanitizedOption = withoutTransientInteraction(sourceOption, config);
  const layoutOption = withExportGrid(sanitizedOption, config.grid);
  const size = exportSize(sourceChart, layoutOption, config);
  const preparedOption = typeof config.prepareOption === 'function'
    ? config.prepareOption(layoutOption, { sourceChart, size })
    : layoutOption;
  const option = withoutTransientInteraction(preparedOption || layoutOption, config);
  const pixelRatio = format === 'png' ? exportPixelRatio(size, config.pixelRatio) : 1;
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    width: `${size.width}px`,
    height: `${size.height}px`,
    pointerEvents: 'none',
    background: backgroundColor,
  });
  document.body.appendChild(host);

  let exportChart;
  try {
    const vectorRaster = format === 'png' && config.rasterizeSvg;
    const renderer = format === 'svg' || vectorRaster ? 'svg' : 'canvas';
    exportChart = echarts.init(host, null, {
      renderer,
      ...(renderer === 'canvas' ? { devicePixelRatio: Math.min(window.devicePixelRatio || 1, pixelRatio) } : {}),
    });
    exportChart.setOption(option, { notMerge: true, lazyUpdate: false });
    await waitForChart(exportChart);
    let url = exportChart.getDataURL({
      type: vectorRaster ? 'svg' : format,
      pixelRatio,
      backgroundColor,
      excludeComponents: ['toolbox', 'dataZoom', 'brush'],
    });
    // Large heatmaps can leave incremental canvas paint callbacks after disposal.
    // Rasterizing a complete SVG avoids that lifecycle and retains the vector colors/order.
    if (vectorRaster) url = await rasterizeSvg(url, size, pixelRatio, backgroundColor);
    return { url, name: `${safeFileName(config.fileName)}-${dateStamp()}.${format}` };
  } catch (error) {
    console.error('Export chart failed:', error);
    return false;
  } finally {
    exportChart?.dispose?.();
    host.remove();
  }
}

export async function exportEChart(chartRefOrInstance, config = {}) {
  const chart = resolveChart(chartRefOrInstance);
  if (!chart || chart.isDisposed?.()) return false;
  const sourceOption = chart?.getOption?.() || {};
  const pages = config.pages?.length ? config.pages : [{}];
  const attachments = config.attachments
    ? await config.attachments({ sourceOption, format: config.format, pages: pages.map((page, index) => {
      const settings = { ...config, ...page };
      const size = exportSize(chart, sourceOption, settings);
      return { page: index + 1, ...size, pixelRatio: settings.format === 'png' ? exportPixelRatio(size, settings.pixelRatio) : 1,
        ...settings.pageMetadata };
    }) }) : [];
  if (!config.pages?.length && !attachments.length) {
    const result = await renderExport(chartRefOrInstance, config);
    if (result) triggerDownload(result.url, result.name);
    return Boolean(result);
  }
  const files = [...attachments];
  for (const [index, page] of pages.entries()) {
    config.onProgress?.(index + 1, pages.length);
    const result = await renderExport(chartRefOrInstance, { ...config, ...page, pages: undefined });
    if (!result) return false;
    files.push({ name: result.name, bytes: dataUrlBytes(result.url) });
  }
  downloadChartArchive(files, config.fileName);
  return true;
}

export function downloadChartArchive(files, fileName) {
  downloadBlob(createChartArchive(files), `${safeFileName(fileName)}-${dateStamp()}.zip`);
}

export function withChartExport(option, chartRef, config) {
  if (!config || !option) return option;
  const toolbox = Array.isArray(option.toolbox) ? option.toolbox[0] || {} : option.toolbox || {};
  const feature = { ...(toolbox.feature || {}) };
  delete feature.saveAsImage;
  feature.myExport = {
    show: true,
    title: config.title || '导出图形',
    icon: DOWNLOAD_ICON,
    onclick: () => { void exportEChart(chartRef, config); },
  };
  return {
    ...option,
    toolbox: {
      show: true,
      right: 18,
      top: 4,
      itemSize: 16,
      iconStyle: { borderColor: '#94a3b8', borderWidth: 1.2 },
      emphasis: { iconStyle: { borderColor: '#475569' } },
      ...toolbox,
      ...(config.toolbox || {}),
      feature,
    },
  };
}

export { withoutTransientInteraction, withExportGrid, exportSize };
