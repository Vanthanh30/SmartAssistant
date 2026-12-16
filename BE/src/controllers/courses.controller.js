import { sendData } from '../shared/AppError.js';
export function courseController(service) {
  return {
    remove: async (req, res) =>
      sendData(req, res, await service.remove(req.auth.user.ma_nguoi_dung, req.ids.ma_mon_hoc)),
    get: async (req, res) =>
      sendData(req, res, await service.get(req.auth.user.ma_nguoi_dung, req.ids.ma_mon_hoc)),
    create: async (req, res) =>
      sendData(req, res, await service.create(req.auth.user.ma_nguoi_dung, req.input), 201),
    patch: async (req, res) =>
      sendData(
        req,
        res,
        await service.patch(req.auth.user.ma_nguoi_dung, req.ids.ma_mon_hoc, req.input),
      ),
    list: async (req, res) =>
      res.json({
        ...(await service.list(req.auth.user.ma_nguoi_dung, req.filters)),
        requestId: req.requestId,
      }),
  };
}
