import { sendData } from '../shared/AppError.js';

export function learningController(learning) {
  const owner = (req) => req.auth.user.ma_nguoi_dung;
  return {
    policy: async (req, res) =>
      sendData(req, res, await learning.policy(owner(req), req.ids.ma_mon_hoc)),
    outline: async (req, res) =>
      sendData(
        req,
        res,
        await learning.outline(owner(req), req.ids.ma_mon_hoc, req.input.danh_sach_ma_tai_lieu),
      ),
    list: async (req, res) =>
      res.json({
        ...(await learning.list(owner(req), req.ids.ma_mon_hoc, req.filters)),
        requestId: req.requestId,
      }),
    create: async (req, res) =>
      sendData(req, res, await learning.create(req.auth, req.ids.ma_mon_hoc, req.input), 201),
    get: async (req, res) =>
      sendData(req, res, await learning.detail(owner(req), req.ids.ma_bai_on_tap)),
    remove: async (req, res) =>
      sendData(req, res, await learning.remove(req.auth, req.ids.ma_bai_on_tap)),
    attempts: async (req, res) =>
      sendData(req, res, await learning.attempts(owner(req), req.ids.ma_bai_on_tap)),
    start: async (req, res) =>
      sendData(req, res, await learning.start(req.auth, req.ids.ma_bai_on_tap, req.input), 201),
    attempt: async (req, res) =>
      sendData(req, res, await learning.attemptDetail(owner(req), req.ids.ma_lan_lam_bai)),
    confirm: async (req, res) =>
      sendData(req, res, await learning.confirm(req.auth, req.ids.ma_lan_lam_bai, req.input)),
    submit: async (req, res) =>
      sendData(req, res, await learning.submit(req.auth, req.ids.ma_lan_lam_bai, req.input)),
  };
}
