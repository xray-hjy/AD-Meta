export default function EmptyState({ message = '暂无数据' }) {
  return (
    <div className="state-view" role="status">
      <p>{message}</p>
    </div>
  );
}
