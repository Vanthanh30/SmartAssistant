import { requireOrigin, requireCsrf } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { studentRateLimit } from '../middlewares/rateLimit.js';
import { idParams } from '../shared/idSchema.js';
import { studentRouter } from '../shared/studentRouter.js';
import { conversationsRequestSchemas } from '../modules/conversations/requestSchema.js';
import { historyQuerySchema, transcriptQuerySchema } from '../modules/conversations/schema.js';
import { sourceService } from '../modules/documents/sourceService.js';
import { conversationService } from '../modules/conversations/service.js';
import { conversationController } from '../controllers/conversations.controller.js';

export function conversationRoutes(pool, auth, config, services = {}) {
  const router = studentRouter(auth, config, ['/conversations', '/courses']);
  const schemas = conversationsRequestSchemas(config);
  const service = conversationService(pool, config);
  const controller = conversationController(service, sourceService(pool, config));
  const params = (key) => validate(idParams(key), 'params', 'ids');
  const mutate = [requireOrigin(config), requireCsrf];
  const limit = services.studentLimit || studentRateLimit();
  router.get('/conversations', validate(historyQuerySchema, 'query', 'filters'), controller.list);
  router.get(
    '/courses/:ma_mon_hoc/conversations',
    params('ma_mon_hoc'),
    validate(historyQuerySchema.omit({ ma_mon_hoc: true }), 'query', 'filters'),
    controller.listForCourse,
  );
  router.post(
    '/courses/:ma_mon_hoc/conversations',
    ...mutate,
    params('ma_mon_hoc'),
    validate(schemas.createConversation),
    controller.create,
  );
  router.get(
    '/conversations/:ma_hoi_thoai',
    params('ma_hoi_thoai'),
    validate(transcriptQuerySchema, 'query', 'filters'),
    controller.get,
  );
  router.get(
    '/conversations/:ma_hoi_thoai/formulas/:ma_luot_hoi_dap/:blockId',
    validate(schemas.formulaParams, 'params', 'ids'),
    controller.formula,
  );
  router.patch(
    '/conversations/:ma_hoi_thoai',
    ...mutate,
    params('ma_hoi_thoai'),
    validate(schemas.renameConversation),
    controller.rename,
  );
  router.delete(
    '/conversations/:ma_hoi_thoai',
    ...mutate,
    params('ma_hoi_thoai'),
    controller.remove,
  );
  router.post(
    '/conversations/:ma_hoi_thoai/questions',
    ...mutate,
    limit,
    params('ma_hoi_thoai'),
    validate(schemas.askQuestion),
    controller.ask,
  );
  return router;
}
