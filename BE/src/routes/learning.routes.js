import { requireOrigin, requireCsrf } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { studentRateLimit } from '../middlewares/rateLimit.js';
import { idParams } from '../shared/idSchema.js';
import { studentRouter } from '../shared/studentRouter.js';
import { learningRequestSchemas } from '../modules/learning/requestSchema.js';
import { pageInput } from '../shared/paginationSchema.js';
import { startInput } from '../modules/learning/schema.js';
import { learningService } from '../modules/learning/service.js';
import { learningController } from '../controllers/learning.controller.js';

export function learningRoutes(pool, auth, config, services = {}) {
  const router = studentRouter(auth, config, ['/learning-sets', '/learning-attempts', '/courses']);
  const schemas = learningRequestSchemas(config);
  const controller = learningController(learningService(pool, config));
  const params = (key) => validate(idParams(key), 'params', 'ids');
  const mutate = [requireOrigin(config), requireCsrf];
  const limit = services.studentLimit || studentRateLimit();
  router.get('/courses/:ma_mon_hoc/learning-policy', params('ma_mon_hoc'), controller.policy);
  router.get(
    '/courses/:ma_mon_hoc/learning-sets',
    params('ma_mon_hoc'),
    validate(pageInput, 'query', 'filters'),
    controller.list,
  );
  router.post(
    '/courses/:ma_mon_hoc/learning-outline',
    ...mutate,
    limit,
    params('ma_mon_hoc'),
    validate(schemas.outlineInput),
    controller.outline,
  );
  router.post(
    '/courses/:ma_mon_hoc/learning-sets',
    ...mutate,
    limit,
    params('ma_mon_hoc'),
    validate(schemas.createInput),
    controller.create,
  );
  router.get('/learning-sets/:ma_bai_on_tap', params('ma_bai_on_tap'), controller.get);
  router.delete(
    '/learning-sets/:ma_bai_on_tap',
    ...mutate,
    params('ma_bai_on_tap'),
    controller.remove,
  );
  router.get(
    '/learning-sets/:ma_bai_on_tap/attempts',
    params('ma_bai_on_tap'),
    controller.attempts,
  );
  router.post(
    '/learning-sets/:ma_bai_on_tap/attempts',
    ...mutate,
    params('ma_bai_on_tap'),
    validate(startInput),
    controller.start,
  );
  router.get('/learning-attempts/:ma_lan_lam_bai', params('ma_lan_lam_bai'), controller.attempt);
  router.post(
    '/learning-attempts/:ma_lan_lam_bai/confirm-answer',
    ...mutate,
    params('ma_lan_lam_bai'),
    validate(schemas.confirmAnswer),
    controller.confirm,
  );
  router.post(
    '/learning-attempts/:ma_lan_lam_bai/submit',
    ...mutate,
    params('ma_lan_lam_bai'),
    validate(schemas.submitAnswers),
    controller.submit,
  );
  return router;
}
