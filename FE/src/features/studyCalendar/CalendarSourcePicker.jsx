import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/useAuth.js';
import { getLearningPolicy, getStudyOutline, listStudyDocuments } from '../learning/api.js';
import { KnowledgeScope } from '../learning/KnowledgeScope.jsx';
import { outlineLeaves, outlineScopePayload } from '../learning/outlineScope.js';
import { Button } from '../../components/ui/Button.jsx';

export function CalendarSourcePicker({ ma_mon_hoc, scope = {}, onChange }) {
  const { data: auth } = useAuth();
  const [search, setSearch] = useState('');
  const [settled, setSettled] = useState('');
  const enabled = auth?.schemaVersion === 16 && !!ma_mon_hoc;
  const documents = useQuery({
    queryKey: ['learning', 'documents', auth?.user.ma_nguoi_dung, ma_mon_hoc],
    enabled,
    queryFn: ({ signal }) => listStudyDocuments(ma_mon_hoc, signal),
    retry: false,
  });
  const policy = useQuery({
    queryKey: ['learning', 'policy', auth?.user.ma_nguoi_dung, ma_mon_hoc],
    enabled,
    queryFn: ({ signal }) => getLearningPolicy(ma_mon_hoc, signal),
    staleTime: 30000,
    retry: false,
  });
  const ready = (documents.data || []).filter((doc) => doc.trang_thai === 'ready');
  const ids = scope.danh_sach_ma_tai_lieu || [];
  const selectionKey = [...ids].sort().join(',');
  useEffect(() => {
    const timer = setTimeout(() => setSettled(selectionKey), 400);
    return () => clearTimeout(timer);
  }, [selectionKey]);
  const outline = useQuery({
    queryKey: [
      'learning',
      'outline',
      auth?.user.ma_nguoi_dung,
      ma_mon_hoc,
      [...ids].sort(),
      documents.data?.filter((doc) => ids.includes(doc.ma_tai_lieu)).map((doc) => [doc.ma_tai_lieu, doc.ngay_xu_ly]),
    ],
    enabled: enabled && !!policy.data && ids.length > 0 && selectionKey === settled,
    queryFn: ({ signal }) =>
      getStudyOutline(
        ma_mon_hoc,
        [...ids].sort(),
        auth.csrfToken,
        signal,
        policy.data.outlineTimeoutMs + 10000,
      ),
    staleTime: 120000,
    retry: false,
  });
  const primary = ready.find((doc) => doc.ma_tai_lieu === ids[0]);
  // An unset initial selection selects the first available PDF. An explicit
  // empty selection stays empty so "Bỏ chọn" never silently selects it again.
  useEffect(() => {
    if (enabled && scope.danh_sach_ma_tai_lieu === undefined && ready.length && policy.data)
      onChange({ danh_sach_ma_tai_lieu: [ready[0].ma_tai_lieu] }, ready[0]);
  }, [enabled, scope.danh_sach_ma_tai_lieu, ready, policy.data, onChange]);
  const leaves = outlineLeaves(outline.data);
  const selectionCurrent = scope.outlineFingerprint === outline.data?.fingerprint;
  const selected = scope.unitIds
    ? selectionCurrent
      ? scope.unitIds
      : []
    : scope.pageRange
      ? []
      : leaves.map((node) => node.id);
  function chooseDocuments(next) {
    const danh_sach_ma_tai_lieu = [...new Set(next)].sort();
    onChange(
      { danh_sach_ma_tai_lieu },
      ready.find((doc) => doc.ma_tai_lieu === danh_sach_ma_tai_lieu[0]),
    );
  }
  function chooseUnits(unitIds) {
    onChange(
      {
        danh_sach_ma_tai_lieu: ids,
        ...(unitIds.length
          ? outlineScopePayload(outline.data, unitIds)
          : { unitIds: [], outlineFingerprint: outline.data.fingerprint }),
      },
      primary,
    );
  }
  function choosePages(key, value) {
    onChange(
      {
        danh_sach_ma_tai_lieu: ids,
        pageRange: { from: 1, to: primary.so_trang, ...scope.pageRange, [key]: Number(value) },
      },
      primary,
    );
  }
  const query =
    selectionKey === settled
      ? outline
      : { ...outline, data: undefined, isPending: true, isError: false };
  return (
    <div className="calendar-source-picker calendar-wide">
      <fieldset>
        <legend>Tài liệu cần học</legend>
        {!ma_mon_hoc ? (
          <p className="hint">Chọn môn học trước.</p>
        ) : documents.isPending || policy.isPending ? (
          <p role="status">Đang tải tài liệu…</p>
        ) : documents.isError || policy.isError ? (
          <div role="alert">
            <p>{documents.error?.message || policy.error?.message}</p>
            <Button
              onClick={() => {
                void documents.refetch();
                void policy.refetch();
              }}
            >
              Thử lại
            </Button>
          </div>
        ) : (
          <>
            <p className="hint">
              Đã chọn {ids.length}/{ready.length} tài liệu · Tối đa {policy.data.maxDocuments} tài
              liệu. Nội dung trùng được gom, giữ lại phần bổ sung.
            </p>
            {ready.length > 6 && (
              <label>
                Tìm tài liệu
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
            )}
            <div className="calendar-source-actions">
              <Button
                disabled={!ready.length}
                onClick={() =>
                  chooseDocuments(ready.slice(0, policy.data.maxDocuments).map((doc) => doc.ma_tai_lieu))
                }
              >
                {ready.length > policy.data.maxDocuments
                  ? `Chọn ${policy.data.maxDocuments} tài liệu đầu`
                  : 'Chọn tất cả'}
              </Button>
              <Button disabled={!ids.length} onClick={() => chooseDocuments([])}>
                Bỏ chọn tài liệu
              </Button>
            </div>
            <div className="calendar-source-list">
              {ready
                .filter((doc) =>
                  doc.ten_tai_lieu.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
                )
                .map((doc) => (
                  <label key={doc.ma_tai_lieu} className="calendar-check">
                    <input
                      type="checkbox"
                      checked={ids.includes(doc.ma_tai_lieu)}
                      disabled={!ids.includes(doc.ma_tai_lieu) && ids.length >= policy.data.maxDocuments}
                      onChange={(event) =>
                        chooseDocuments(
                          event.target.checked
                            ? [...ids, doc.ma_tai_lieu]
                            : ids.filter((id) => id !== doc.ma_tai_lieu),
                        )
                      }
                    />
                    <span>
                      {doc.ten_tai_lieu} · {doc.so_trang} trang
                    </span>
                  </label>
                ))}
            </div>
            {!ready.length && <p className="hint">Chưa có PDF sẵn sàng trong môn này.</p>}
          </>
        )}
      </fieldset>
      {!!ids.length && (
        <KnowledgeScope
          query={query}
          selected={selected}
          onChange={chooseUnits}
          documentCount={ids.length}
          legend="Các phần muốn học"
          errorHint="Bạn có thể thử lại hoặc tiếp tục với toàn bộ tài liệu đã chọn."
        />
      )}
      {ids.length === 1 && primary && (
        <details className="calendar-page-scope-details">
          <summary>Chọn riêng khoảng trang · {primary.so_trang} trang</summary>
          <p className="hint">Chọn khoảng trang sẽ thay cho lựa chọn phần kiến thức.</p>
          <div className="calendar-form-grid">
            <label>
              Từ trang
              <input
                required
                type="number"
                min={1}
                max={primary.so_trang}
                value={scope.pageRange?.from || 1}
                onChange={(event) => choosePages('from', event.target.value)}
              />
            </label>
            <label>
              Đến trang
              <input
                required
                type="number"
                min={scope.pageRange?.from || 1}
                max={primary.so_trang}
                value={scope.pageRange?.to || primary.so_trang}
                onChange={(event) => choosePages('to', event.target.value)}
              />
            </label>
          </div>
        </details>
      )}
      {scope.pageRange && (
        <p role="status" className="hint">
          Phạm vi đang chọn: trang {scope.pageRange.from}–{scope.pageRange.to}.
        </p>
      )}
      {scope.unitIds?.length === 0 && (
        <p role="alert" className="field-error">
          Chọn ít nhất một phần kiến thức muốn học.
        </p>
      )}
      {scope.unitIds?.length > 0 && outline.data && !selectionCurrent && (
        <p role="alert" className="field-error">
          Phạm vi tài liệu đã thay đổi. Hãy chọn lại các phần kiến thức.
        </p>
      )}
    </div>
  );
}
