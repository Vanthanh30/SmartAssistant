import { Link } from 'react-router-dom';

export function Brand({ to = '/', compact = false }) {
  return <Link to={to} className="brand" aria-label="Trợ lý học tập thông minh — trang chủ">
    <span className="brand-mark"><img src="/logo.svg?v=2" width="42" height="42" alt="" aria-hidden="true"/></span>
    <span className={`brand-name ${compact ? 'brand-compact' : ''}`}>Trợ lý học tập<small>Không gian học thông minh</small></span>
  </Link>;
}
