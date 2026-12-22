import { Router } from 'express';
import * as docs from './docs.controller';

/** Documents opened from links in alerts: no login, the signed token in the path is the permission. */
export const docsPublicRoutes = Router();

docsPublicRoutes.get('/docs/:token', docs.open);

/** No signed-in routes in this module. */
const router = Router();
export default router;
