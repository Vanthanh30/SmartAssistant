import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/useAuth.js';
import { getLearningPolicy, getStudyOutline, listStudyDocuments } from '../learning/api.js';
import { KnowledgeScope } from '../learning/KnowledgeScope.jsx';
import { outlineLeaves, outlineScopePayload } from '../learning/outlineScope.js';
import { Button } from '../../components/ui/Button.jsx';

export function CalendarSourcePicker({ courseId, scope = {}, onChange }) {
  const { data: auth } = useAuth();
  const [search, setSearch] = useState('');
  const [settled, setSettled] = useState('');
  const enabled = auth?.schemaVersion === 16 && !!courseId;
  const documents = useQuery({
    queryKey: ['learning', 'documents', auth?.user.id, courseId],
    enabled,
    queryFn: ({ signal }) => listStudyDocuments(courseId, signal),
    retry: false,
  });
  const policy = useQuery({
    queryKey: ['learning', 'policy', auth?.user.id, courseId],
    enabled,
    queryFn: ({ signal }) => getLearningPolicy(courseId, signal),
    staleTime: 30000,
    retry: false,
  });
  const ready = (documents.data || []).filter((doc) => doc.status === 'ready');
  const ids = scope.documentIds || [];
  const selectionKey = [...ids].sort().join(',');
  useEffect(() => {
    const timer = setTimeout(() => setSettled(selectionKey), 400);
    return () => clearTimeout(timer);
  }, [selectionKey]);
  const outline = useQuery({
    queryKey: [
      'learning',
      'outline',
      auth?.user.id,
      courseId,
      [...ids].sort(),
      documents.data?.filter((doc) => ids.includes(doc.id)).map((doc) => [doc.id, doc.updatedAt]),
    ],
    enabled: enabled && !!policy.data && ids.length > 0 && selectionKey === settled,
    queryFn: ({ signal }) =>
      getStudyOutline(
        courseId,
        [...ids].sort(),
        auth.csrfToken,
        signal,
        policy.data.outlineTimeoutMs + 10000,
      ),
    staleTime: 120000,
    retry: false,
  });
  const primary = ready.find((doc) => doc.id === ids[0]);
  // An unset initial selection selects the first available PDF. An explicit
  // empty selection stays empty so "Bỏ chọn" never silently selects it again.
  useEffect(() => {
    if (enabled && scope.documentIds === undefined && ready.length && policy.data)
      onChange({ documentIds: [ready[0].id] }, ready[0]);
  }, [enabled, scope.documentIds, ready, policy.data, onChange]);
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
    const documentIds = [...new Set(next)].sort();
    onChange(
      { documentIds },
      ready.find((doc) => doc.id === documentIds[0]),
    );
  }
  function chooseUnits(unitIds) {
    onChange(
      {
        documentIds: ids,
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
        documentIds: ids,
        pageRange: { from: 1, to: primary.pageCount, ...scope.pageRange, [key]: Number(value) },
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
        {!courseId ? (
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
                  chooseDocuments(ready.slice(0, policy.data.maxDocuments).map((doc) => doc.id))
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
                  doc.fileName.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
                )
                .map((doc) => (
                  <label key={doc.id} className="calendar-check">
                    <input
                      type="checkbox"
                      checked={ids.includes(doc.id)}
                      disabled={!ids.includes(doc.id) && ids.length >= policy.data.maxDocuments}
                      onChange={(event) =>
                        chooseDocuments(
                          event.target.checked
                            ? [...ids, doc.id]
                            : ids.filter((id) => id !== doc.id),
                        )
                      }
                    />
                    <span>
                      {doc.fileName} · {doc.pageCount} trang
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
          <summary>Chọn riêng khoảng trang · {primary.pageCount} trang</summary>
          <p className="hint">Chọn khoảng trang sẽ thay cho lựa chọn phần kiến thức.</p>
          <div className="calendar-form-grid">
            <label>
              Từ trang
              <input
                required
                type="number"
                min={1}
                max={primary.pageCount}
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
                max={primary.pageCount}
                value={scope.pageRange?.to || primary.pageCount}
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
