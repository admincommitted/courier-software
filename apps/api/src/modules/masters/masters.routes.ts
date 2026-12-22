import { Router } from 'express';
import { requirePermission, requirePortalUser } from '../../middlewares/auth.middleware';
import { uploadFile } from '../../middlewares/upload.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as addressBook from './address-book/address-book.controller';
import { entryBody, pincodeBody, pincodeSearchQuery, searchQuery, updateEntryBody } from './address-book/address-book.validation';
import * as masters from './masters.controller';
import {
  companyBody, csvBody, customerBody, customerListQuery, fuelBody, hubBody, seriesBody, serviceBody, updateCompanyBody, updateCustomerBody, updateHubBody,
  updateSeriesBody, updateServiceBody, updateVendorBody, updateZoneBody, vendorBody, zoneBody,
} from './masters.validation';
import { CustomerMainSchema, ServiceSettingsSchema, VendorSettingsSchema } from './party-settings';
import * as party from './party-settings/party-settings.controller';
import * as simple from './simple-masters/simple-masters.controller';
import { listQuery as simpleListQuery, recordBody, updateRecordBody } from './simple-masters/simple-masters.validation';

/**
 * Masters (signed-in): companies + invoice ranges, hubs, customers, vendors + fuel surcharge, services, zones,
 * address book + booking info + pincode master, the small masters (/masters/:type), and the big
 * customer / service / vendor settings forms.
 */
const router = Router();

// ---------------------------------------------------------------- companies
router.get('/companies', requirePermission('companies:view'), masters.listCompanies);
router.post('/companies', requirePermission('companies:create'), validate({ body: companyBody }), masters.createCompany);
router.patch('/companies/:id', requirePermission('companies:update'), validate({ body: updateCompanyBody }), masters.updateCompany);
router.post('/companies/:id/invoice-series', requirePermission('companies:update'), validate({ body: seriesBody }), masters.addSeries);
router.patch('/companies/:id/invoice-series/:sid', requirePermission('companies:update'), validate({ body: updateSeriesBody }), masters.updateSeries);

// ---------------------------------------------------------------- hubs
router.get('/hubs', requirePermission('hubs:view'), masters.listHubs);
router.post('/hubs', requirePermission('hubs:create'), validate({ body: hubBody }), masters.createHub);
router.patch('/hubs/:id', requirePermission('hubs:update'), validate({ body: updateHubBody }), masters.updateHub);

// ---------------------------------------------------------------- customers (+ address book, booking info, settings form)
router.get('/customers', requirePermission('customers:view'), validate({ query: customerListQuery }), masters.listCustomers);
router.get('/customers/:id', requirePermission('customers:view'), masters.getCustomer);
router.post('/customers', requirePermission('customers:create'), validate({ body: customerBody }), masters.createCustomer);
router.patch('/customers/:id', requirePermission('customers:update'), validate({ body: updateCustomerBody }), masters.updateCustomer);

router.get('/customers/:id/address-book', requirePermission('awb:view'), validate({ query: searchQuery }), addressBook.list);
router.post('/customers/:id/address-book', requirePermission('awb:create'), validate({ body: entryBody }), addressBook.create);
router.get('/customers/:id/booking-info', requirePermission('awb:create'), addressBook.bookingInfo);

router.get('/customers/:id/form', requirePermission('customers:view'), party.customerForm);
router.put('/customers/:id/form/main', requirePermission('customers:update'), validate({ body: CustomerMainSchema }), party.saveCustomerMain);
router.put('/customers/:id/form/:section', requirePermission('customers:update'), party.saveCustomerSection);

router.patch('/address-book/:id', requirePermission('awb:update'), validate({ body: updateEntryBody }), addressBook.update);
router.post('/address-book/:id/kyc-file', requirePermission('awb:update'), uploadFile(), addressBook.uploadKycFile);
router.get('/address-book/:id/kyc-file', requirePermission('awb:view'), addressBook.downloadKycFile);

// ---------------------------------------------------------------- pincode master
router.get('/pincodes', requirePermission('hubs:view'), validate({ query: pincodeSearchQuery }), addressBook.searchPincodes);
router.put('/pincodes', requirePermission('hubs:update'), validate({ body: pincodeBody }), addressBook.upsertPincode);
router.post('/pincodes/import', requirePermission('hubs:update'), validate({ body: csvBody }), addressBook.importPincodes);
router.get('/pincodes/:country/:pincode', requirePermission('awb:view'), addressBook.lookupPincode);

// ---------------------------------------------------------------- vendors
router.get('/vendors', requirePermission('vendors:view'), masters.listVendors);
router.post('/vendors', requirePermission('vendors:create'), validate({ body: vendorBody }), masters.createVendor);
router.post('/vendors/fuel', requirePermission('vendors:update'), validate({ body: fuelBody }), masters.addFuel);
router.patch('/vendors/:id', requirePermission('vendors:update'), validate({ body: updateVendorBody }), masters.updateVendor);
router.get('/vendors/:id/fuel', requirePermission('vendors:view'), masters.vendorFuel);
router.get('/vendors/:id/settings', requirePermission('vendors:view'), party.vendorSettings);
router.put('/vendors/:id/settings', requirePermission('vendors:update'), validate({ body: VendorSettingsSchema }), party.saveVendorSettings);
router.put('/vendors/:id/switches', requirePermission('vendors:update'), party.saveVendorSwitches);

// ---------------------------------------------------------------- services
router.get('/services', requirePermission('services:view'), masters.listServices);
router.post('/services', requirePermission('services:create'), validate({ body: serviceBody }), masters.createService);
router.patch('/services/:id', requirePermission('services:update'), validate({ body: updateServiceBody }), masters.updateService);
router.get('/services/:id/settings', requirePermission('services:view'), party.serviceSettings);
router.put('/services/:id/settings', requirePermission('services:update'), validate({ body: ServiceSettingsSchema }), party.saveServiceSettings);
router.put('/services/:id/switches', requirePermission('services:update'), party.saveServiceSwitches);

// ---------------------------------------------------------------- zones
router.get('/zones', requirePermission('zones:view'), masters.listZones);
router.post('/zones', requirePermission('zones:create'), validate({ body: zoneBody }), masters.createZone);
router.patch('/zones/:id', requirePermission('zones:update'), validate({ body: updateZoneBody }), masters.updateZone);
router.delete('/zones/:id', requirePermission('zones:delete'), masters.removeZone);

// ---------------------------------------------------------------- switch catalogue (customer / service / vendor forms)
router.get('/party-settings/switches', requirePermission('customers:view'), party.switchCatalog);

// ---------------------------------------------------------------- small masters (fixed paths before "/masters/:type")
router.get('/masters/types', requirePermission('masters:view'), simple.types);
router.get('/masters/:type', requirePermission('masters:view'), validate({ query: simpleListQuery }), simple.list);
router.get('/masters/:type/options', requirePermission('masters:view'), simple.options);
router.get('/masters/:type/export.csv', requirePermission('masters:export'), simple.exportCsv);
router.post('/masters/:type/import', requirePermission('masters:import'), validate({ body: csvBody }), simple.importCsv);
router.post('/masters/:type', requirePermission('masters:create'), validate({ body: recordBody }), simple.create);
router.patch('/masters/:type/:id', requirePermission('masters:update'), validate({ body: updateRecordBody }), simple.update);
router.delete('/masters/:type/:id', requirePermission('masters:delete'), simple.remove);

// ---------------------------------------------------------------- customer portal
router.get('/portal/announcements', requirePortalUser, requirePermission('portal:use'), simple.portalAnnouncements);

export default router;
