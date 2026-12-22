import { Router } from 'express';
import { requirePermission, requirePortalUser } from '../../middlewares/auth.middleware';
import { uploadFile } from '../../middlewares/upload.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as docs from './awb-docs/awb-docs.controller';
import { attachmentFields, cloneBody, commentBody, podFields } from './awb-docs/awb-docs.validation';
import * as shipments from './shipments.controller';
import { CreateShipmentSchema, ListShipmentsSchema, SalesBillingSchema, UpdateShipmentSchema } from './shipments.schemas';
import { awbLabelsQuery, bookingLayoutBody, forwardingNoBody, importBody, inScanBody, reasonBody, unholdBody } from './shipments.validation';

/** /api/shipments (AWB entry, labels, hold, sales billing, attachments, comments, POD, clone) and the portal's AWB documents. */
const router = Router();

// fixed paths before "/shipments/:id"
router.get('/shipments', requirePermission('awb:view'), validate({ query: ListShipmentsSchema }), shipments.list);
router.get('/shipments/export.csv', requirePermission('awb:export'), validate({ query: ListShipmentsSchema }), shipments.exportCsv);
router.get('/shipments/import/template', requirePermission('awb:import'), shipments.importTemplate);
router.post('/shipments/import', requirePermission('awb:import'), validate({ body: importBody }), shipments.importCsv);
router.post('/shipments', requirePermission('awb:create'), validate({ body: CreateShipmentSchema }), shipments.create);
router.get('/shipments/booking-fields', requirePermission('awb:view'), shipments.bookingFields);
router.put('/shipments/booking-fields/layout', requirePermission('masters:update'), validate({ body: bookingLayoutBody }), shipments.bookingLayout);
router.get('/shipments/awb-labels', requirePermission('awb:view'), validate({ query: awbLabelsQuery }), shipments.awbLabels);
router.post('/shipments/inscan', requirePermission('awb:inscan'), validate({ body: inScanBody }), shipments.inScan);

router.get('/shipments/:id/awb-label', requirePermission('awb:view'), shipments.awbLabel);
router.get('/shipments/:id', requirePermission('awb:view'), shipments.get);
router.patch('/shipments/:id', requirePermission('awb:update'), validate({ body: UpdateShipmentSchema }), shipments.update);
router.post('/shipments/:id/carrier-book', requirePermission('awb:carrier_book'), shipments.carrierBook);
router.patch('/shipments/:id/forwarding-no', requirePermission('awb.vendor:edit'), validate({ body: forwardingNoBody }), shipments.forwardingNo);
router.get('/shipments/:id/label', requirePermission('awb:view'), shipments.carrierLabel);
router.get('/shipments/:id/commercial-invoice', requirePermission('awb:view'), shipments.commercialInvoice);
router.post('/shipments/:id/hold', requirePermission('awb:hold'), validate({ body: reasonBody }), shipments.hold);
router.post('/shipments/:id/unhold', requirePermission('awb:hold'), validate({ body: unholdBody }), shipments.unhold);
router.get('/shipments/:id/history', requirePermission('awb:view'), shipments.history);
router.put('/shipments/:id/sales-billing', requirePermission('awb.sales:edit'), validate({ body: SalesBillingSchema }), shipments.salesBilling);
router.delete('/shipments/:id/sales-billing', requirePermission('awb.sales:edit'), shipments.resetSalesBilling);
router.post('/shipments/:id/cancel', requirePermission('awb:delete'), validate({ body: reasonBody }), shipments.cancel);

// AWB edit page tabs (awb-docs)
router.get('/shipments/:id/attachments', requirePermission('awb:view'), docs.attachments);
router.post('/shipments/:id/attachments', requirePermission('awb:update'), uploadFile(), validate({ body: attachmentFields }), docs.addAttachment);
router.get('/shipments/:id/attachments/:aid', requirePermission('awb:view'), docs.downloadAttachment);
router.delete('/shipments/:id/attachments/:aid', requirePermission('awb:update'), docs.removeAttachment);
router.get('/shipments/:id/comments', requirePermission('awb:view'), docs.comments);
router.post('/shipments/:id/comments', requirePermission('awb:view'), validate({ body: commentBody }), docs.addComment);
router.post('/shipments/:id/pod', requirePermission('drs:pod_upload'), uploadFile(), validate({ body: podFields }), docs.uploadPod);
router.post('/shipments/:id/clone', requirePermission('awb:create'), validate({ body: cloneBody }), docs.clone);

// What the customer sees: shared attachments and non-internal comments; they can reply.
router.get('/portal/shipments/:awb/attachments', requirePortalUser, requirePermission('portal:use'), docs.attachments);
router.get('/portal/shipments/:awb/attachments/:aid', requirePortalUser, requirePermission('portal:use'), docs.downloadAttachment);
router.get('/portal/shipments/:awb/comments', requirePortalUser, requirePermission('portal:use'), docs.comments);
router.post('/portal/shipments/:awb/comments', requirePortalUser, requirePermission('portal:use'), validate({ body: commentBody }), docs.addComment);

export default router;
