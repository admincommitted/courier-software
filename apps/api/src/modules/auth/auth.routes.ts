import { Router } from 'express';
import { validate } from '../../middlewares/validate.middleware';
import * as auth from './auth.controller';
import { loginBody } from './auth.validation';

/** /api/auth/login: no login needed. */
export const authPublicRoutes = Router();
authPublicRoutes.post('/auth/login', validate({ body: loginBody }), auth.login);

/** /api/auth/*: signed-in user. */
const router = Router();
router.post('/auth/logout', auth.logout);
router.get('/auth/me', auth.me);
router.get('/auth/permissions', auth.permissions);

export default router;
