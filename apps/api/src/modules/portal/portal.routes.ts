import { Router } from 'express';
import { requirePermission, requirePortalUser } from '../../middlewares/auth.middleware';
import { uploadFile } from '../../middlewares/upload.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as kyc from './kyc/kyc.controller';
import { kycReviewBody } from './kyc/kyc.validation';
import * as portal from './portal.controller';
import { bookBody, ledgerQuery, pickupBody, portalShipmentListQuery, quoteBody, ticketBody, ticketCommentBody } from './portal.validation';
import * as portalUsers from './portal-users/portal-users.controller';
import { portalUserBody, updatePortalUserBody } from './portal-users/portal-users.validation';

/**
 * /api/portal/* (customer portal: a login tied to one customer, permission portal:use) and the staff side:
 * /api/customers/:customerId/portal-users, /api/customers/:id/kyc.
 */
const router = Router();
const portalUse = [requirePortalUser, requirePermission('portal:use')];

router.get('/portal/me', ...portalUse, portal.me);

// ----- shipments -----
router.get('/portal/services', ...portalUse, portal.services);
router.post('/portal/quote', ...portalUse, validate({ body: quoteBody }), portal.quote);
router.get('/portal/shipments', ...portalUse, validate({ query: portalShipmentListQuery }), portal.listShipments);
router.post('/portal/shipments', ...portalUse, validate({ body: bookBody }), portal.book);
router.get('/portal/shipments/:awb', ...portalUse, portal.getShipment);
router.get('/portal/shipments/:awb/label', ...portalUse, portal.label);
router.post('/portal/shipments/:awb/cancel', ...portalUse, portal.cancelShipment);

// ----- pickups -----
router.get('/portal/pickups', ...portalUse, portal.listPickups);
router.post('/portal/pickups', ...portalUse, validate({ body: pickupBody }), portal.createPickup);

// ----- billing -----
router.get('/portal/invoices', ...portalUse, portal.listInvoices);
router.get('/portal/invoices/:id/print', ...portalUse, portal.printInvoice);
router.get('/portal/ledger', ...portalUse, validate({ query: ledgerQuery }), portal.ledger);

// ----- complaints -----
router.get('/portal/tickets', ...portalUse, portal.listTickets);
router.post('/portal/tickets', ...portalUse, validate({ body: ticketBody }), portal.createTicket);
router.get('/portal/tickets/:id', ...portalUse, portal.getTicket);
router.post('/portal/tickets/:id/comments', ...portalUse, validate({ body: ticketCommentBody }), portal.commentTicket);

// ----- KYC: the customer's own (multipart: type, number, file) -----
router.get('/portal/kyc', ...portalUse, kyc.portalGet);
router.post('/portal/kyc', ...portalUse, uploadFile(), kyc.portalSubmit);

// ----- staff: a customer's portal logins and KYC -----
router.get('/customers/:customerId/portal-users', requirePermission('customers:view'), portalUsers.list);
router.post('/customers/:customerId/portal-users', requirePermission('customers:update'), validate({ body: portalUserBody }), portalUsers.create);
router.patch('/customers/:customerId/portal-users/:userId', requirePermission('customers:update'), validate({ body: updatePortalUserBody }), portalUsers.update);

router.get('/customers/:id/kyc', requirePermission('customers:view'), kyc.get);
router.get('/customers/:id/kyc/doc', requirePermission('customers:view'), kyc.doc);
router.post('/customers/:id/kyc/review', requirePermission('customers:update'), validate({ body: kycReviewBody }), kyc.review);

export default router;
