import { Router } from 'express';
import { requirePermission } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as crm from './crm.controller';
import * as followUps from './follow-ups/follow-ups.controller';
import { followUpCreateBody, followUpDoneBody, followUpListQuery } from './follow-ups/follow-ups.validation';
import * as inquiries from './inquiries/inquiries.controller';
import { convertBody, inquiryCreateBody, inquiryListQuery, inquiryUpdateBody } from './inquiries/inquiries.validation';
import * as tasks from './tasks/tasks.controller';
import { taskCreateBody, taskListQuery, taskUpdateBody } from './tasks/tasks.validation';
import * as tickets from './tickets/tickets.controller';
import { ticketCommentBody, ticketCreateBody, ticketListQuery, ticketUpdateBody } from './tickets/tickets.validation';

/** /api/tickets, /api/inquiries, /api/follow-ups, /api/tasks, /api/crm/summary. */
const router = Router();

router.get('/tickets', requirePermission('crm:view'), validate({ query: ticketListQuery }), tickets.list);
router.post('/tickets', requirePermission('crm:create'), validate({ body: ticketCreateBody }), tickets.create);
router.get('/tickets/:id', requirePermission('crm:view'), tickets.get);
router.patch('/tickets/:id', requirePermission('crm:update'), validate({ body: ticketUpdateBody }), tickets.update);
router.post('/tickets/:id/comments', requirePermission('crm:view'), validate({ body: ticketCommentBody }), tickets.comment);

router.get('/inquiries', requirePermission('crm:view'), validate({ query: inquiryListQuery }), inquiries.list);
router.post('/inquiries', requirePermission('crm:create'), validate({ body: inquiryCreateBody }), inquiries.create);
router.get('/inquiries/:id', requirePermission('crm:view'), inquiries.get);
router.patch('/inquiries/:id', requirePermission('crm:update'), validate({ body: inquiryUpdateBody }), inquiries.update);
router.post('/inquiries/:id/convert', requirePermission('customers:create'), validate({ body: convertBody }), inquiries.convert);

router.get('/follow-ups', requirePermission('crm:view'), validate({ query: followUpListQuery }), followUps.list);
router.post('/follow-ups', requirePermission('crm:create'), validate({ body: followUpCreateBody }), followUps.create);
router.post('/follow-ups/:id/done', requirePermission('crm:view'), validate({ body: followUpDoneBody }), followUps.done);

router.get('/tasks', requirePermission('crm:view'), validate({ query: taskListQuery }), tasks.list);
router.post('/tasks', requirePermission('crm:create'), validate({ body: taskCreateBody }), tasks.create);
router.patch('/tasks/:id', requirePermission('crm:view'), validate({ body: taskUpdateBody }), tasks.update);

router.get('/crm/summary', requirePermission('crm:view'), crm.summary);

export default router;
