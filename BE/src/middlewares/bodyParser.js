import express from 'express';
export const bodyParser = (req, res, next) =>
  /^\/api\/v1\/(?:lich-hoc|ket-noi\/google|thong-bao-hoc)(?:\/|$)/.test(req.path)
    ? next()
    : express.json({
        limit:
          /\/learning-sets$/.test(req.path) ||
          /\/learning-attempts\/[1-9][0-9]{0,19}\/submit$/.test(req.path)
            ? '1mb'
            : /\/learning-attempts\/[1-9][0-9]{0,19}\/confirm-answer$/.test(req.path)
              ? '64kb'
              : '16kb',
      })(req, res, next);
