import { sendData } from '../shared/AppError.js';
export function userController(service) {
  return {
    get: async (req, res) => sendData(req, res, await service.profile(req.auth.user.ma_nguoi_dung)),
    overview: async (req, res) =>
      sendData(req, res, await service.overview(req.auth.user.ma_nguoi_dung)),
    patch: async (req, res) =>
      sendData(req, res, await service.update(req.auth.user.ma_nguoi_dung, req.input)),
    changePassword: async (req, res) =>
      sendData(req, res, await service.changePassword(req.auth.user.ma_nguoi_dung, req.input)),
    upload: async (req, res) =>
      sendData(req, res, await service.uploadAvatar(req.auth.user.ma_nguoi_dung, req.file)),
    avatar: async (req, res) =>
      res.type('image/webp').send(await service.avatar(req.auth.user.ma_nguoi_dung)),
  };
}
