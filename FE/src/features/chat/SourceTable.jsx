import { useId, useState } from 'react';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';

// Keep the original table available for ket_qua_kiem_chung without repeating it in
// the main answer. Mount once, on first expansion, and retain the fetched image.
export function SourceTable({ citation, onOpen, children }) {
  const [expanded, setExpanded] = useState(false);
  const [opened, setOpened] = useState(false);
  const panelId = useId();
  const pageLabel = citation.trang_bat_dau === citation.trang_ket_thuc
    ? `Trang ${citation.trang_bat_dau}` : `Trang ${citation.trang_bat_dau}–${citation.trang_ket_thuc}`;
  return (
    <div className="answer-source-table">
      <Button className="answer-source-table-toggle" aria-expanded={expanded} aria-controls={panelId}
        onClick={() => { setOpened(true); setExpanded(value => !value); }}>
        <ChevronDown size={16} aria-hidden="true" />
        <span>Xem bảng gốc · {pageLabel}</span>
      </Button>
      <div id={panelId} hidden={!expanded} className="answer-source-table-panel">
        {opened && (citation.sourceDeleted
          ? <p className="hint">Không thể mở bảng gốc: nguồn không còn khả dụng.</p>
          : <>{children}
            {onOpen && <Button className="answer-source-table-open" onClick={() => onOpen(citation)}>
              <ExternalLink size={14} aria-hidden="true" /> Mở trang gốc · {pageLabel}
            </Button>}
          </>)}
      </div>
    </div>
  );
}
