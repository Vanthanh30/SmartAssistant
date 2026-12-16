import { useState } from 'react';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { outlineLeaves, outlineSourceLabel } from './outlineScope.js';

export function KnowledgeScope({ query, selected, onChange, documentCount, legend = 'Phạm vi luyện tập', errorHint = 'Bạn vẫn có thể tạo bộ học cho toàn bộ tài liệu đã chọn.' }) {
  const [expanded, setExpanded] = useState([]),
    [filter, setFilter] = useState('');
  const outline = query.data,
    leaves = outlineLeaves(outline);
  const toggle = (node) => {
    const ids = (node.children || [node]).map((child) => child.id);
    onChange(
      ids.every((id) => selected.includes(id))
        ? selected.filter((id) => !ids.includes(id))
        : [...new Set([...selected, ...ids])],
    );
  };
  const badge = (node) => {
    const origins = node.origins || node.children.flatMap((child) => child.origins);
    const count = new Set(origins.map((origin) => origin.ma_tai_lieu)).size;
    return (
      <span className="study-topic-page-pill" title={outlineSourceLabel(node, outline.documents)}>
        {count > 1
          ? `${count} nguồn`
          : `tr. ${Math.min(...origins.map((o) => o.trang_bat_dau))}${Math.max(...origins.map((o) => o.trang_ket_thuc)) !== Math.min(...origins.map((o) => o.trang_bat_dau)) ? `–${Math.max(...origins.map((o) => o.trang_ket_thuc))}` : ''}`}
      </span>
    );
  };
  return (
    <fieldset className="study-scope">
      <legend>{legend}</legend>
      {!documentCount ? (
        <p className="hint">Chọn tài liệu để xem các phần kiến thức.</p>
      ) : query.isPending ? (
        <p role="status">Đang sắp xếp các phần kiến thức từ tài liệu đã chọn…</p>
      ) : query.isError ? (
        <div role="alert">
          <p>{query.error.message}</p>
          <Button onClick={() => query.refetch()}>Thử lại</Button>
          <p className="hint">{errorHint}</p>
        </div>
      ) : (
        outline && (
          <div className="study-topics-picker">
            <h3 className="study-outline-title">{outline.title}</h3>
            <p className="hint">
              {documentCount} tài liệu · Nội dung cùng chủ đề được gom thành một mục, giữ lại các
              phần bổ sung.
            </p>
            <div className="study-topics-picker-bar">
              <div className="study-topics-picker-summary">
                <small>
                  {!selected.length ? (
                    <>Chưa chọn phần kiến thức</>
                  ) : selected.length < leaves.length ? (
                    <>
                      Đã chọn{' '}
                      <strong>
                        {selected.length}/{leaves.length}
                      </strong>{' '}
                      phần kiến thức
                    </>
                  ) : (
                    <>
                      Đang chọn <strong>toàn bộ {leaves.length} phần kiến thức</strong>
                    </>
                  )}
                </small>
              </div>
              <div className="study-topics-picker-actions">
                <button type="button" onClick={() => onChange(leaves.map((leaf) => leaf.id))}>
                  Chọn tất cả
                </button>
                <button type="button" onClick={() => onChange([])}>
                  Bỏ chọn phần
                </button>
              </div>
            </div>
            {leaves.length >= 8 && (
              <div className="study-topic-search">
                <Search size={14} />
                <input
                  type="search"
                  aria-label="Tìm phần kiến thức"
                  placeholder="Tìm phần kiến thức…"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
              </div>
            )}
            <div className="study-topics-checkbox-list study-knowledge-tree">
              {outline.sections
                .filter(
                  (section) =>
                    !filter ||
                    `${section.title} ${section.children.map((child) => child.title).join(' ')}`
                      .toLowerCase()
                      .includes(filter.toLowerCase()),
                )
                .map((section) => {
                  const checked = section.children.filter((child) =>
                    selected.includes(child.id),
                  ).length;
                  const open = expanded.includes(section.id) || Boolean(filter);
                  return (
                    <div key={section.id} className="study-structure-group has-children">
                      <div className={`study-topic-check-item ${checked ? 'is-checked' : ''}`}>
                        <label className="study-topic-check-main">
                          <input
                            type="checkbox"
                            checked={checked === section.children.length}
                            ref={(el) => {
                              if (el)
                                el.indeterminate = checked > 0 && checked < section.children.length;
                            }}
                            onChange={() => toggle(section)}
                          />
                          <span className="study-topic-check-title">{section.title}</span>
                        </label>
                        <div className="study-topic-check-meta">
                          {badge(section)}
                          <button
                            type="button"
                            className="study-chapter-expand-btn"
                            aria-expanded={open}
                            onClick={() =>
                              setExpanded((previous) =>
                                previous.includes(section.id)
                                  ? previous.filter((id) => id !== section.id)
                                  : [...previous, section.id],
                              )
                            }
                          >
                            <span>{section.children.length} phần</span>
                            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </button>
                        </div>
                      </div>
                      {open && (
                        <div className="study-chapter-children">
                          {section.children
                            .filter(
                              (child) =>
                                !filter ||
                                section.title.toLowerCase().includes(filter.toLowerCase()) ||
                                child.title.toLowerCase().includes(filter.toLowerCase()),
                            )
                            .map((child) => (
                              <label
                                key={child.id}
                                className={`study-topic-check-item is-child ${selected.includes(child.id) ? 'is-checked' : ''}`}
                              >
                                <span className="study-topic-check-main">
                                  <input
                                    type="checkbox"
                                    checked={selected.includes(child.id)}
                                    onChange={() => toggle(child)}
                                  />
                                  <span className="study-topic-check-title">{child.title}</span>
                                </span>
                                {badge(child)}
                              </label>
                            ))}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        )
      )}
    </fieldset>
  );
}
