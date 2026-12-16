import { sendData } from '../shared/AppError.js';
import { sendPdfContent } from './pdf.controller.js';
import { sourceFingerprint } from '../modules/conversations/sourceIntegrity.js';
import { json } from '../shared/repository.js';

export function documentController(documents, sources) {
  const owner = (req) => req.auth.user.ma_nguoi_dung;
  return {
    list: async (req, res) =>
      res.json({
        ...(await documents.list(owner(req), req.ids.ma_mon_hoc, req.filters)),
        requestId: req.requestId,
      }),
    upload: async (req, res) =>
      sendData(req, res, await documents.upload(req.auth, req.ids.ma_mon_hoc, req.file), 202),
    restoreIndex: async (req, res) =>
      sendData(req, res, await documents.restoreIndex(req.auth, req.ids.ma_mon_hoc)),
    get: async (req, res) =>
      sendData(req, res, await documents.get(owner(req), req.ids.ma_tai_lieu)),
    process: async (req, res) =>
      sendData(req, res, await documents.enqueue(req.auth, req.ids.ma_tai_lieu), 202),
    content: async (req, res) =>
      sendPdfContent(req, res, await documents.content(owner(req), req.ids.ma_tai_lieu)),
    remove: async (req, res) =>
      sendData(req, res, await documents.remove(req.auth, req.ids.ma_tai_lieu)),
    chunk: async (req, res) => {
      const chunk = await sources.chunk(owner(req), req.ids.ma_tai_lieu, req.ids.ma_doan_tai_lieu);
      if (!chunk)
        return res
          .status(404)
          .json({ error: { code: 'SOURCE_NOT_FOUND', message: 'Nguồn không còn khả dụng.' } });
      sendData(req, res, {
        ma_doan_tai_lieu: String(chunk.ma_doan_tai_lieu),
        ma_tai_lieu: req.ids.ma_tai_lieu,
        noi_dung: chunk.noi_dung,
        sourceFingerprint: sourceFingerprint(chunk.noi_dung, json(chunk.vi_tri_tren_trang)),
        trang_bat_dau: chunk.trang_bat_dau,
        trang_ket_thuc: chunk.trang_ket_thuc,
      });
    },
  };
}
