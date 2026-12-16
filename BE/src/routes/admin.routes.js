import { Router } from 'express';
import { validate } from '../middlewares/validate.js';
import { requireOrigin, requireCsrf } from '../middlewares/auth.js';
import { userIdSchema, userQuerySchema, statusSchema } from '../modules/admin/users/schema.js';
import {
  adminDocumentQuerySchema,
  courseFilterQuerySchema,
} from '../modules/admin/documents/schema.js';
import { adminService } from '../modules/admin/service.js';
import { adminController } from '../controllers/admin.controller.js';

export function adminRoutes(pool, config) {
  const router = Router();
  const controller = adminController(adminService(pool, config));
  const mutate = [requireOrigin(config), requireCsrf];
  router.get('/users', validate(userQuerySchema, 'query', 'filters'), controller.listUsers);
  router.get(
    '/users/:ma_nguoi_dung',
    validate(userIdSchema, 'params', 'ids'),
    controller.userDetail,
  );
  router.patch(
    '/users/:ma_nguoi_dung/status',
    ...mutate,
    validate(userIdSchema, 'params', 'ids'),
    validate(statusSchema),
    controller.updateUserStatus,
  );
  router.get(
    '/documents',
    validate(adminDocumentQuerySchema, 'query', 'filters'),
    controller.listDocuments,
  );
  router.get(
    '/documents/courses',
    validate(courseFilterQuerySchema, 'query', 'filters'),
    controller.listCourses,
  );
  router.get('/documents/:ma_tai_lieu', controller.documentDetail);
  router.get('/documents/:ma_tai_lieu/content', controller.documentContent);
  router.delete('/documents/:ma_tai_lieu', ...mutate, controller.removeDocument);
  router.get('/dashboard', controller.dashboard);
  return router;
}
