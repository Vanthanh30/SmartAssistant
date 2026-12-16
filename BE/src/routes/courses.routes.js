import { noStore } from '../middlewares/noStore.js';
import { Router } from 'express';
import { requireAuth, requireRole, requireOrigin, requireCsrf } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import {
  courseCreateSchema,
  coursePatchSchema,
  courseIdSchema,
  courseQuerySchema,
} from '../modules/courses/schema.js';
import { courseController } from '../controllers/courses.controller.js';
import { courseService } from '../modules/courses/service.js';
import { courseRepository } from '../modules/courses/repository.js';

export function courseRoutes(pool, auth, config) {
  const router = Router();
  const controller = courseController(courseService(courseRepository(pool)));
  router.use(requireAuth(auth, config), requireRole('student'), noStore);
  const mutate = [requireOrigin(config), requireCsrf];
  router.get('/', validate(courseQuerySchema, 'query', 'filters'), controller.list);
  router.post('/', ...mutate, validate(courseCreateSchema), controller.create);
  router.get('/:ma_mon_hoc', validate(courseIdSchema, 'params', 'ids'), controller.get);
  router.patch(
    '/:ma_mon_hoc',
    ...mutate,
    validate(courseIdSchema, 'params', 'ids'),
    validate(coursePatchSchema),
    controller.patch,
  );
  if (config.DB_SCHEMA_VERSION === 16)
    router.delete(
      '/:ma_mon_hoc',
      ...mutate,
      validate(courseIdSchema, 'params', 'ids'),
      controller.remove,
    );
  return router;
}
