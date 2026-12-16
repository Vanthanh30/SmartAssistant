import { requireOrigin, requireCsrf } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { pdfUpload } from '../middlewares/upload.js';
import { studentRateLimit } from '../middlewares/rateLimit.js';
import { idParams } from '../shared/idSchema.js';
import { pageInput } from '../shared/paginationSchema.js';
import { documentsRequestSchemas } from '../modules/documents/requestSchema.js';
import { sourceService } from '../modules/documents/sourceService.js';
import { documentService } from '../modules/documents/service.js';
import { documentController } from '../controllers/documents.controller.js';
import { studentRouter } from '../shared/studentRouter.js';

export function documentRoutes(pool, auth, config, services = {}) {
  const router = studentRouter(auth, config, ['/documents', '/courses']);
  const schemas = documentsRequestSchemas();
  const service = documentService(pool, config);
  const controller = documentController(service, sourceService(pool, config));
  const params = (key) => validate(idParams(key), 'params', 'ids');
  const mutate = [requireOrigin(config), requireCsrf];
  const limit = services.studentLimit || studentRateLimit();
  const upload = pdfUpload(config);
  router.get(
    '/courses/:ma_mon_hoc/documents',
    params('ma_mon_hoc'),
    validate(pageInput, 'query', 'filters'),
    controller.list,
  );
  router.post(
    '/courses/:ma_mon_hoc/documents',
    ...mutate,
    limit,
    params('ma_mon_hoc'),
    upload,
    controller.upload,
  );
  router.post(
    '/courses/:ma_mon_hoc/documents/restore-index',
    ...mutate,
    params('ma_mon_hoc'),
    controller.restoreIndex,
  );
  router.get('/documents/:ma_tai_lieu', params('ma_tai_lieu'), controller.get);
  router.post(
    '/documents/:ma_tai_lieu/process',
    ...mutate,
    params('ma_tai_lieu'),
    controller.process,
  );
  router.get('/documents/:ma_tai_lieu/content', params('ma_tai_lieu'), controller.content);
  router.delete('/documents/:ma_tai_lieu', ...mutate, params('ma_tai_lieu'), controller.remove);
  router.get(
    '/documents/:ma_tai_lieu/chunks/:ma_doan_tai_lieu',
    validate(schemas.chunkParams, 'params', 'ids'),
    controller.chunk,
  );
  return router;
}
