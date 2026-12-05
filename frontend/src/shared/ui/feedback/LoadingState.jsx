import BrandLoader from '../../brand/BrandLoader';
import './loading-state.css';

export default function LoadingState({ message = '正在读取数据…', variant = 'section', className = '' }) {
  const Wrapper = variant === 'inline' ? 'span' : 'div';
  return (
    <Wrapper className={`loading-state loading-state--${variant} ${className}`.trim()} role="status">
      <span className="loading-state__message">
        <BrandLoader />
        {message}
      </span>
    </Wrapper>
  );
}
