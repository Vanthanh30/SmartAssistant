import { sendData } from '../shared/AppError.js';

export function conversationController(chat, sources) {
  const owner = (req) => req.auth.user.ma_nguoi_dung;
  return {
    list: async (req, res) =>
      res.json({ ...(await chat.list(owner(req), req.filters)), requestId: req.requestId }),
    listForCourse: async (req, res) =>
      res.json({
        ...(await chat.list(owner(req), { ...req.filters, ma_mon_hoc: req.ids.ma_mon_hoc })),
        requestId: req.requestId,
      }),
    create: async (req, res) =>
      sendData(req, res, await chat.create(owner(req), req.ids.ma_mon_hoc, req.input), 201),
    get: async (req, res) =>
      sendData(req, res, await chat.get(owner(req), req.ids.ma_hoi_thoai, req.filters)),
    formula: async (req, res) => {
      const bytes = await sources.formula(owner(req), req.ids);
      if (!bytes) return res.status(404).end();
      return res
        .set({
          'Content-Type': 'image/png',
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        })
        .send(bytes);
    },
    remove: async (req, res) =>
      sendData(req, res, await chat.remove(owner(req), req.ids.ma_hoi_thoai)),
    rename: async (req, res) =>
      sendData(req, res, await chat.rename(owner(req), req.ids.ma_hoi_thoai, req.input)),
    ask: async (req, res) =>
      sendData(req, res, await chat.ask(req.auth, req.ids.ma_hoi_thoai, req.input)),
  };
}
