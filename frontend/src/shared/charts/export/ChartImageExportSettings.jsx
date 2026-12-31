import StyledSelect from '../../ui/selection/StyledSelect';
import ChoiceGrid from '../../ui/selection/ChoiceGrid';
import { useState } from 'react';
import { exportPixelRatio } from './imageExportSize';

const STORAGE_KEY = 'admeta:chart:export-defaults:v1';
const FACTORY = { format: 'svg', size: 'auto', pixelRatio: 2, width: 1800, height: 1000 };
const presets = { standard: { width: 1100, height: 640 }, large: { width: 1800, height: 1000 } };

function readDefaults(storageKey, defaults) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved) return defaults;
    return {
      format: saved.format === 'png' ? 'png' : 'svg',
      size: ['auto', 'standard', 'large', 'custom'].includes(saved.size) ? saved.size : 'auto',
      pixelRatio: [1, 2, 3, 4].includes(saved.pixelRatio) ? saved.pixelRatio : 2,
      width: Math.max(640, Math.min(60000, Number(saved.width) || 1800)),
      height: Math.max(420, Math.min(60000, Number(saved.height) || 1000)),
    };
  } catch { return defaults; }
}

const dimensionLimit = 60000;
const atLeast = (size, minimum) => ({
  width: Math.max(minimum.width, Math.round(size?.width || 0)),
  height: Math.max(minimum.height, Math.round(size?.height || 0)),
});

export default function ChartImageExportSettings({ action, close, storageKey = STORAGE_KEY, draft, onDraftChange }) {
  const defaults = { ...FACTORY, format: action.defaultFormat === 'png' ? 'png' : 'svg',
    pixelRatio: action.defaultPixelRatio || FACTORY.pixelRatio };
  const [settings, setSettings] = useState(() => draft || readDefaults(storageKey, defaults));
  const [message, setMessage] = useState('');
  const portalContainer = document.fullscreenElement || undefined;
  const changeSettings = next => {
    setSettings(next);
    onDraftChange?.(next);
  };
  const update = (key, value) => { changeSettings({ ...settings, [key]: value }); setMessage(''); };
  const minimum = atLeast(action.minimumSize, { width: 640, height: 420 });
  const suggested = typeof action.suggestedSize === 'function' ? action.suggestedSize() : action.suggestedSize;
  const standard = atLeast(presets.standard, minimum);
  const large = atLeast(presets.large, minimum);
  const size = settings.size === 'auto' ? atLeast(suggested || standard, minimum)
    : settings.size === 'standard' ? standard : settings.size === 'large' ? large
      : { width: Number(settings.width), height: Number(settings.height) };
  const valid = Number.isInteger(size.width) && Number.isInteger(size.height)
    && size.width >= minimum.width && size.width <= dimensionLimit
    && size.height >= minimum.height && size.height <= dimensionLimit;
  const ratio = valid ? exportPixelRatio(size, settings.pixelRatio) : 1;
  const saveDefaults = () => {
    try { localStorage.setItem(storageKey, JSON.stringify(settings)); setMessage('已保存为默认设置'); }
    catch { setMessage('浏览器未允许保存设置，本次仍可导出'); }
  };
  const restoreDefaults = () => {
    changeSettings(defaults);
    try { localStorage.removeItem(storageKey); } catch { /* Optional browser storage. */ }
    setMessage('已恢复推荐设置');
  };
  return <form className="chart-image-export" onSubmit={event => {
    event.preventDefault();
    if (!valid) return;
    void action.onClick({ format: settings.format, ...size, pixelRatio: settings.pixelRatio, sizeMode: settings.size });
    close();
  }}>
    <span className="chart-image-export__label">图像格式</span>
    <ChoiceGrid className="chart-image-export__formats" role="group" aria-label="图像格式">
      {['svg', 'png'].map(format => <button key={format} type="button" className="analysis-button"
        aria-pressed={settings.format === format} onClick={() => update('format', format)}>
        <strong>{format.toUpperCase()}</strong>{' '}<span>{format === 'svg' ? '可缩放的矢量图' : '可设置分辨率的位图'}</span>
        {settings.format === format && <svg className="chart-image-export__checkmark" viewBox="0 0 16 16" aria-hidden="true">
          <path d="m3.5 8 3 3 6-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>}
      </button>)}
    </ChoiceGrid>
    {action.settingsContent && <div className="chart-image-export__specific">{action.settingsContent}</div>}
    <label className="chart-export-field">导出尺寸<StyledSelect aria-label="导出尺寸" portalContainer={portalContainer}
      value={settings.size} onChange={event => update('size', event.target.value)}>
      <option value="auto">自动适配完整图表（推荐）</option>
      <option value="standard">{`标准 · ${standard.width} × ${standard.height}`}</option>
      <option value="large">{`大图 · ${large.width} × ${large.height}`}</option>
      <option value="custom">自定义尺寸</option>
    </StyledSelect></label>
    {settings.size === 'custom' ? <div className="chart-image-export__dimensions">
      <label>宽度（px）<input type="number" required min={minimum.width} max={dimensionLimit} step="1" value={settings.width} onChange={event => update('width', event.target.value)} /></label>
      <span aria-hidden="true">×</span>
      <label>高度（px）<input type="number" required min={minimum.height} max={dimensionLimit} step="1" value={settings.height} onChange={event => update('height', event.target.value)} /></label>
    </div> : null}
    <label className="chart-export-field">分辨率<StyledSelect aria-label="分辨率" portalContainer={portalContainer}
      value={settings.pixelRatio} disabled={settings.format === 'svg'} onChange={event => update('pixelRatio', Number(event.target.value))}>
      <option value="1">1× · 标准</option><option value="2">2× · 高清（推荐）</option>
      <option value="3">3× · 高精度</option><option value="4">4× · 超清</option>
    </StyledSelect></label>
    <div className="chart-image-export__summary" aria-live="polite">
      <strong>{valid ? settings.format === 'svg' ? `${size.width} × ${size.height} · SVG 矢量`
        : `${Math.floor(size.width * ratio)} × ${Math.floor(size.height * ratio)} px · PNG` : '请输入有效的尺寸'}</strong>
      {settings.format === 'png' && valid && ratio < settings.pixelRatio && <span>已按图像尺寸调整实际输出分辨率。</span>}
      <span>{action.summary || '导出当前图表内容，保留样式和图例选择。'}</span>
      {!valid && settings.size === 'custom' && <span>当前图至少需要 {minimum.width} × {minimum.height} px。</span>}
    </div>
    <div className="chart-image-export__defaults">
      <button type="button" className="analysis-button" disabled={!valid} onClick={saveDefaults}>设为默认</button>
      <button type="button" className="analysis-button" onClick={restoreDefaults}>恢复默认</button>
    </div>
    {message ? <p role="status" className="chart-image-export__message">{message}</p> : null}
    <button type="submit" disabled={!valid} className="analysis-button chart-export-submit">
      {action.downloadLabel || `下载 ${settings.format.toUpperCase()} 图像`}
    </button>
  </form>;
}
