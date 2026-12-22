import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { uploadFile } from '../../middlewares/upload.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as roles from './roles/roles.controller';
import { roleBody, updateRoleBody } from './roles/roles.validation';
import * as users from './users.controller';
import { createUserBody, listUsersQuery, updateUserBody, userFileParams } from './users.validation';

/** /api/users, /api/roles, /api/staff (signed-in staff). */
const router = Router();

// fixed paths before "/users/:id"
router.get('/users', requirePermission('users:view'), validate({ query: listUsersQuery }), users.list);
router.get('/users/export.csv', requirePermission('users:export'), validate({ query: listUsersQuery }), users.exportCsv);
router.get('/users/permissions.csv', requirePermission('users:export'), validate({ query: listUsersQuery }), users.permissionsCsv);
router.get('/users/:id', requirePermission('users:view'), users.get);
router.post('/users', requirePermission('users:create'), validate({ body: createUserBody }), users.create);
router.patch('/users/:id', requirePermission('users:update'), validate({ body: updateUserBody }), users.update);
router.post('/users/:id/files/:kind', requirePermission('users:update'), uploadFile(), validate({ params: userFileParams }), users.uploadFile);
router.get('/users/:id/files/:kind', requirePermission('users:view'), validate({ params: userFileParams }), users.downloadFile);

router.get('/staff', requirePermission('awb:view'), users.staff);

router.get('/roles', requirePermission('roles:view'), roles.list);
router.post('/roles', requirePermission('roles:create'), validate({ body: roleBody }), roles.create);
router.patch('/roles/:id', requirePermission('roles:update'), validate({ body: updateRoleBody }), roles.update);

export default router;
