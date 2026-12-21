export default function ErrorState({ title = '数据读取失败', message, onRetry }) {
  return (
    <div className="state-view state-view--error" role="alert">
      <span className="state-view__icon" aria-hidden="true">!</span>
      <p>{title}</p>
      {message ? <small>{message}</small> : null}
      {onRetry ? <button type="button" className="analysis-button" onClick={() => onRetry()}>重试</button> : null}
    </div>
  );
}
