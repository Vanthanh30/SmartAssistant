import { noStore } from '../middlewares/noStore.js';
import { avatarUpload } from '../middlewares/upload.js';
import { avatarRateLimit } from '../middlewares/rateLimit.js';
import { Router } from 'express';
import { requireAuth, requireRole, requireOrigin, requireCsrf } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { profileSchema, changePasswordSchema } from '../modules/users/schema.js';
import { userController } from '../controllers/users.controller.js';
import { userService } from '../modules/users/service.js';
import { userRepository } from '../modules/users/repository.js';

export function userRoutes(pool, auth, config) {
  const router = Router();
  const controller = userController(userService(userRepository(pool), config));
  router.use(requireAuth(auth, config), requireRole('student'), noStore);
  const mutate = [requireOrigin(config), requireCsrf];
  router.get('/me', controller.get);
  router.get('/me/overview', controller.overview);
  router.patch('/me', ...mutate, validate(profileSchema), controller.patch);
  router.post('/me/password', ...mutate, validate(changePasswordSchema), controller.changePassword);
  router.get('/me/avatar', controller.avatar);
  router.post('/me/avatar', ...mutate, avatarRateLimit(), avatarUpload(), controller.upload);
  return router;
}
