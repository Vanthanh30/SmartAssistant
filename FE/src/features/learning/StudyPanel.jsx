import { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import { Button } from '../../components/ui/Button.jsx';
import { Modal } from '../../components/Modal.jsx';
import {
  listSets,
  createSet,
  deleteSet,
  getStudyOutline,
  getLearningPolicy,
  listStudyDocuments,
} from './api.js';
import { StudyContent } from './StudyPage.jsx';
import { Layers, ExternalLink, Trash2, ArrowRight } from 'lucide-react';

import { KnowledgeScope } from './KnowledgeScope.jsx';
import { outlineLeaves, outlineScopePayload } from './outlineScope.js';
import { QUIZ_ANSWER_MODES, quizModePresentation } from './quizPresentation.js';

export function StudyPanel({ ma_mon_hoc }) {
  const { data: auth } = useAuth();
  const supportsScopedStudy = auth.schemaVersion === 16;
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const openedSet = params.get('studySet');
  function openSet(id) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete('studyAttempt');
      next.set('studySet', id);
      return next;
    });
  }
  const [page, setPage] = useState(1);
  const [documentPage, setDocumentPage] = useState(1);
  const [documentSearch, setDocumentSearch] = useState('');
  const [selected, setSelected] = useState([]);
  const [kind, setKind] = useState('quiz');
  const [quizAnswerMode, setQuizAnswerMode] = useState('choice');
  const quizPresentation = quizModePresentation(quizAnswerMode);
  const minimumCount = kind === 'quiz' ? quizPresentation.minimumCount : 1;
  const [title, setTitle] = useState('');
  const [count, setCount] = useState(5);
  const [unitSelection, setUnitSelection] = useState({ fingerprint: null, ids: [] });
  const documentSelectionTouched = useRef(false);
  const [deleting, setDeleting] = useState(null);
  const request = useRef(null);
  const key = ['learning', 'list', auth.user.ma_nguoi_dung, ma_mon_hoc];
  const sets = useQuery({
    queryKey: [...key, page],
    queryFn: ({ signal }) => listSets(ma_mon_hoc, page, signal),
    retry: false,
  });
  const documents = useQuery({
    queryKey: ['learning', 'documents', auth.user.ma_nguoi_dung, ma_mon_hoc],
    queryFn: ({ signal }) => listStudyDocuments(ma_mon_hoc, signal),
    retry: false,
    enabled: !openedSet,
    refetchInterval: 15000,
  });
  const policy = useQuery({
    queryKey: ['learning', 'policy', auth.user.ma_nguoi_dung, ma_mon_hoc],
    queryFn: ({ signal }) => getLearningPolicy(ma_mon_hoc, signal),
    staleTime: 30000,
    retry: false,
  });
  const maxDocuments = policy.data?.maxDocuments;
  const readyDocs = (documents.data || []).filter((doc) => doc.trang_thai === 'ready');
  const readyIds = readyDocs
    .map((doc) => doc.ma_tai_lieu)
    .sort()
    .join(',');
  useEffect(() => {
    if (!maxDocuments) return;
    const ready = readyIds.split(',').filter(Boolean);
    setSelected((previous) =>
      documentSelectionTouched.current
        ? previous.filter((id) => ready.includes(id)).slice(0, maxDocuments)
        : ready.slice(0, maxDocuments),
    );
  }, [readyIds, maxDocuments]);
  const documentPageSize = 12;
  const filteredDocuments = (documents.data || []).filter((doc) =>
    doc.ten_tai_lieu.toLocaleLowerCase().includes(documentSearch.trim().toLocaleLowerCase()),
  );
  const lastDocumentPage = Math.max(1, Math.ceil(filteredDocuments.length / documentPageSize));
  const currentDocumentPage = Math.min(documentPage, lastDocumentPage);
  const visibleDocuments = filteredDocuments.slice(
    (currentDocumentPage - 1) * documentPageSize,
    currentDocumentPage * documentPageSize,
  );
  const selectionKey = [...selected].sort().join(',');
  const [settledSelection, setSettledSelection] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSettledSelection(selectionKey), 400);
    return () => clearTimeout(timer);
  }, [selectionKey]);
  const outline = useQuery({
    queryKey: [
      'learning',
      'outline',
      auth.user.ma_nguoi_dung,
      ma_mon_hoc,
      [...selected].sort(),
      documents.data
        ?.filter((doc) => selected.includes(doc.ma_tai_lieu))
        .map((doc) => [doc.ma_tai_lieu, doc.ngay_xu_ly]),
    ],
    queryFn: ({ signal }) =>
      getStudyOutline(
        ma_mon_hoc,
        [...selected].sort(),
        auth.csrfToken,
        signal,
        policy.data.outlineTimeoutMs + 10000,
      ),
    enabled:
      supportsScopedStudy &&
      Boolean(maxDocuments) &&
      selected.length > 0 &&
      selectionKey === settledSelection &&
      !openedSet,
    staleTime: 120000,
    retry: false,
  });
  const requestedTopicParam = params.get('topic');
  const needle = requestedTopicParam?.toLowerCase();
  const defaultUnitIds = needle
    ? outlineLeaves(outline.data)
        .filter(
          (node) =>
            node.title.toLowerCase().includes(needle) || needle.includes(node.title.toLowerCase()),
        )
        .map((node) => node.id)
    : [];
  const selectedUnitIds =
    unitSelection.fingerprint === outline.data?.fingerprint
      ? unitSelection.ids
      : defaultUnitIds.length
        ? defaultUnitIds
        : outlineLeaves(outline.data).map((unit) => unit.id);
  function setSelectedUnitIds(ids) {
    setUnitSelection({ fingerprint: outline.data?.fingerprint, ids });
  }

  const create = useMutation({
    mutationFn: (body) => createSet(ma_mon_hoc, body, auth.csrfToken),
    retry: false,
    onSuccess: (set) => {
      request.current = null;
      client.invalidateQueries({ queryKey: key });
      openSet(set.ma_bai_on_tap);
    },
  });
  const remove = useMutation({
    mutationFn: (id) => deleteSet(id, auth.csrfToken),
    retry: false,
    onSuccess: () => {
      setDeleting(null);
      client.invalidateQueries({ queryKey: key });
    },
  });

  function submit(event) {
    event.preventDefault();
    const payload = {
      loai_bai: kind,
      quizAnswerMode: kind === 'quiz' ? quizAnswerMode : 'choice',
      ten_bai_on_tap: title.trim().normalize('NFC'),
      count: Number(count),
      danh_sach_ma_tai_lieu: [...selected].sort(),
      ...(auth.schemaVersion === 16 ? { generationMode: 'ai', forceNew: true } : {}),
      ...(supportsScopedStudy && outline.data
        ? outlineScopePayload(outline.data, selectedUnitIds)
        : {}),
    };
    request.current = { body: { ...payload, requestId: crypto.randomUUID() } };
    create.mutate(request.current.body);
  }
  if (openedSet)
    return (
      <div className="study-dock-player">
        <Button
          className="study-dock-back"
          onClick={() => {
            setParams((previous) => {
              const next = new URLSearchParams(previous);
              next.delete('studyAttempt');
              next.delete('studySet');
              return next;
            });
          }}
        >
          ← Bộ học của môn
        </Button>
        <StudyContent key={openedSet} ma_bai_on_tap={openedSet} embedded />
      </div>
    );
  return (
    <section className="study-panel" aria-labelledby="study-title">
      <h2 className="panel-title" id="study-title">
        <Layers size={23} aria-hidden="true" />
        Quiz & flashcard từ tài liệu
      </h2>
      <p>Tạo quiz và flashcard từ tài liệu, kèm nguồn để đối chiếu.</p>
      <form onSubmit={submit} aria-busy={create.isPending}>
        <fieldset disabled={create.isPending}>
          <legend>Tạo bộ học</legend>
          <div className="study-form-grid study-main-fields">
            <label className="study-title-field">
              Tiêu đề (không bắt buộc)
              <input
                placeholder="Tự đặt tên nếu để trống"
                maxLength={150}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              Loại bộ học
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="quiz">Quiz</option>
                <option value="flashcards">Flashcard</option>
              </select>
            </label>
            <label>
              Số câu / thẻ
              <input
                type="number"
                required
                min={minimumCount}
                max={29}
                aria-describedby="study-count-hint"
                value={count}
                onChange={(e) => setCount(e.target.value)}
              />
              <small id="study-count-hint">Từ {minimumCount} đến 29</small>
            </label>
            {kind === 'quiz' && <label>
              Cách trả lời quiz
              <select value={quizAnswerMode} onChange={(e) => setQuizAnswerMode(e.target.value)}>
                {QUIZ_ANSWER_MODES.map((mode) => (
                  <option key={mode.value} value={mode.value}>{mode.optionLabel}</option>
                ))}
              </select>
              {quizPresentation.hint && <small>{quizPresentation.hint}</small>}
            </label>}
          </div>
          <p>
            Đã chọn {selected.length}/{readyDocs.length} tài liệu sẵn sàng
            {maxDocuments ? ` · Tối đa ${maxDocuments} tài liệu` : ''}.
          </p>
          {policy.isError && (
            <p role="alert">
              {policy.error.message} <Button onClick={() => policy.refetch()}>Thử lại</Button>
            </p>
          )}
          {documents.isPending ? (
            <p role="status">Đang tải tài liệu…</p>
          ) : documents.isError ? (
            <p role="alert">
              {documents.error.message} <Button onClick={() => documents.refetch()}>Thử lại</Button>
            </p>
          ) : (
            <>
              <label>
                Tìm tài liệu
                <input
                  type="search"
                  value={documentSearch}
                  placeholder="Tìm theo tên tài liệu…"
                  onChange={(e) => {
                    setDocumentSearch(e.target.value);
                    setDocumentPage(1);
                  }}
                />
              </label>
              <div className="study-document-options">
                {filteredDocuments.length === 0 ? (
                  <p>
                    {documentSearch
                      ? 'Không tìm thấy tài liệu phù hợp.'
                      : 'Chưa có tài liệu. Hãy tải PDF ở phần nguồn phía trên.'}
                  </p>
                ) : (
                  visibleDocuments.map((doc) => (
                    <label key={doc.ma_tai_lieu}>
                      <input
                        type="checkbox"
                        checked={selected.includes(doc.ma_tai_lieu)}
                        disabled={
                          !selected.includes(doc.ma_tai_lieu) &&
                          (doc.trang_thai !== 'ready' ||
                            !maxDocuments ||
                            selected.length >= maxDocuments)
                        }
                        onChange={(e) => {
                          documentSelectionTouched.current = true;
                          setSelected((ids) =>
                            e.target.checked ? [...ids, doc.ma_tai_lieu] : ids.filter((id) => id !== doc.ma_tai_lieu),
                          );
                          setSelectedUnitIds([]);
                        }}
                      />
                      {doc.ten_tai_lieu}{' '}
                      <small>({doc.trang_thai === 'ready' ? 'Sẵn sàng' : doc.trang_thai})</small>
                    </label>
                  ))
                )}
              </div>
              <div className="study-actions">
                <Button
                  disabled={currentDocumentPage <= 1}
                  onClick={() => setDocumentPage(currentDocumentPage - 1)}
                >
                  Nguồn trước
                </Button>
                <span>
                  Trang {currentDocumentPage}/{lastDocumentPage}
                </span>
                <Button
                  disabled={currentDocumentPage >= lastDocumentPage}
                  onClick={() => setDocumentPage(currentDocumentPage + 1)}
                >
                  Nguồn sau
                </Button>
                <Button
                  disabled={!maxDocuments || !readyDocs.length}
                  onClick={() => {
                    documentSelectionTouched.current = true;
                    setSelected(readyDocs.slice(0, maxDocuments).map((doc) => doc.ma_tai_lieu));
                  }}
                >
                  Chọn tất cả sẵn sàng
                </Button>
                <Button
                  onClick={() => {
                    documentSelectionTouched.current = true;
                    setSelected([]);
                    setSelectedUnitIds([]);
                  }}
                >
                  Bỏ chọn tất cả
                </Button>
              </div>
            </>
          )}
          {supportsScopedStudy && (
            <KnowledgeScope
              key={outline.data?.fingerprint || selected.join(',')}
              query={outline}
              selected={selectedUnitIds}
              onChange={setSelectedUnitIds}
              documentCount={selected.length}
            />
          )}
          {outline.data && selectedUnitIds.length > Number(count) && (
            <p className="hint">
              Bộ học có {count} câu/thẻ trong {selectedUnitIds.length} phần đã chọn. Mỗi bộ sẽ lấy
              mẫu trong phạm vi này; hãy chọn ít phần hơn nếu muốn luyện tập tập trung.
            </p>
          )}
          <Button
            type="submit"
            variant="primary"
            disabled={
              !selected.length ||
              !maxDocuments ||
              selectionKey !== settledSelection ||
              create.isPending ||
              (supportsScopedStudy &&
                (outline.isFetching || (outline.data && !selectedUnitIds.length)))
            }
          >
            {create.isPending ? 'Đang tạo bộ học…' : 'Tạo bộ học'}
          </Button>
        </fieldset>
      </form>
      {create.isError && (
        <div role="alert">
          <p>{create.error.message}</p>
          {create.error.fields && (
            <ul>
              {Object.entries(create.error.fields).map(([field, message]) => (
                <li key={field}>
                  {field}: {message}
                </li>
              ))}
            </ul>
          )}
          <p>
            Nếu mất kết nối, gửi lại giữ cùng mã yêu cầu để lấy kết quả đã lưu. Kiểm tra danh sách
            trước khi tạo lượt mới.
          </p>
          <Button onClick={() => sets.refetch()}>Kiểm tra danh sách</Button>{' '}
          <Button
            onClick={() => {
              request.current = null;
              create.reset();
            }}
          >
            Tạo lượt mới
          </Button>
        </div>
      )}
      <details className="session-saved-practice study-saved-sets-box" open>
        <summary>
          <span>Bộ học đã lưu</span>
          {sets.data && <span className="session-saved-count">{sets.data.meta.total} bộ</span>}
        </summary>
        {sets.isPending ? (
          <p role="status" className="study-saved-status">
            Đang tải bộ học…
          </p>
        ) : sets.isError ? (
          <p role="alert" className="study-saved-status">
            {sets.error.message} <Button onClick={() => sets.refetch()}>Thử lại</Button>
          </p>
        ) : sets.data.data.length === 0 ? (
          <p className="study-saved-status hint">
            Chưa có bộ học. Tạo quiz hoặc flashcard từ PDF của bạn.
          </p>
        ) : (
          <>
            <ul className="study-saved-cards">
              {sets.data.data.map((set) => (
                <li key={set.ma_bai_on_tap} className="study-saved-card">
                  <button
                    type="button"
                    className="study-saved-card-main"
                    onClick={() => openSet(set.ma_bai_on_tap)}
                  >
                    <div className="session-saved-item-top">
                      <span
                        className={`session-saved-kind ${set.loai_bai === 'quiz' ? 'is-quiz' : 'is-flashcards'}`}
                      >
                        {set.loai_bai === 'quiz' ? quizModePresentation(set.quizAnswerMode).label : 'Flashcard'}
                      </span>
                      <strong className="study-saved-card-title" title={set.ten_bai_on_tap}>{set.ten_bai_on_tap}</strong>
                    </div>
                    <div className="session-saved-meta">
                      <span>
                        {set.so_cau_hoi} {set.loai_bai === 'quiz' ? 'câu' : 'thẻ'}
                      </span>
                      <span>·</span>
                      <span>{set.knowledgeScope === 'general' ? 'Kiến thức bổ sung ngoài tài liệu' : `${set.so_nguon} trích đoạn`}</span>
                      <span>·</span>
                      <span>
                        {set.so_lan_hoan_thanh > 0
                          ? `Đã ôn ${set.so_lan_hoan_thanh} lượt`
                          : 'Chưa làm'}
                      </span>
                      {set.diem_gan_nhat != null && (
                        <>
                          <span>·</span>
                          <span
                            className={`session-saved-score ${set.diem_gan_nhat >= 70 ? 'is-pass' : ''}`}
                          >
                            Gần nhất: {set.diem_gan_nhat}%
                            {set.scoreDelta != null && set.scoreDelta !== 0
                              ? ` (${set.scoreDelta > 0 ? '+' : ''}${set.scoreDelta}%)`
                              : ''}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                  <div className="study-saved-card-actions">
                    <button
                      type="button"
                      className="study-saved-action-btn is-open"
                      onClick={() => openSet(set.ma_bai_on_tap)}
                    >
                      Mở <ArrowRight size={14} />
                    </button>
                    <Link
                      className="study-saved-action-btn"
                      to={`/app/learning/${set.ma_bai_on_tap}`}
                      title="Mở ở trang riêng toàn màn hình"
                      aria-label={`Mở trang riêng cho ${set.ten_bai_on_tap}`}
                    >
                      <ExternalLink size={15} />
                    </Link>
                    <button
                      type="button"
                      className="study-saved-action-btn is-danger"
                      title="Xóa bộ học"
                      aria-label={`Xóa ${set.ten_bai_on_tap}`}
                      onClick={() => {
                        remove.reset();
                        setDeleting(set);
                      }}
                    >
                      <Trash2 size={15} />
                      <span>Xóa</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            {sets.data.meta.total > 20 && (
              <div className="study-actions" style={{ marginTop: 12 }}>
                <Button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Trước
                </Button>
                <span>Trang {page}</span>
                <Button
                  disabled={page * 20 >= sets.data.meta.total}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Sau
                </Button>
              </div>
            )}
          </>
        )}
      </details>
      <Modal
        title="Xóa bộ học?"
        description="Bộ học, các câu hỏi/thẻ và toàn bộ lịch sử làm bài liên quan sẽ bị xóa vĩnh viễn."
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleting(null);
        }}
      >
        <p>{deleting?.ten_bai_on_tap}</p>
        {remove.isError && <p role="alert">{remove.error.message}</p>}
        <div className="study-actions">
          <Button disabled={remove.isPending} onClick={() => setDeleting(null)}>
            Hủy
          </Button>
          <Button disabled={remove.isPending} onClick={() => remove.mutate(deleting.ma_bai_on_tap)}>
            {remove.isPending ? 'Đang xóa…' : 'Xác nhận xóa'}
          </Button>
        </div>
      </Modal>
    </section>
  );
}
