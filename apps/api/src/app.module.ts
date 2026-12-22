import { AuditModule } from './modules/audit/audit.module';
import { AddressBookModule } from './modules/masters/address-book.module';
import { WeightRulesModule } from './modules/rates/weight-rules.module';
import { ChargesModule } from './modules/rates/charges.module';
import { VendorCostModule } from './modules/accounts/vendor-cost.module';
import { BillingModule } from './modules/billing/billing.module';
import { Controller, Get, Module } from '@nestjs/common';
import { AuthModule } from './modules/auth/auth.module';
import { Public } from './modules/auth/decorators';
import { CarriersModule } from './modules/carriers/carriers.service';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { ManifestsModule } from './modules/manifests/manifests.module';
import { MastersModule } from './modules/masters/masters.module';
import { SimpleMastersModule } from './modules/masters/simple-masters.module';
import { FinanceModule } from './modules/accounts/finance.module';
import { ReportBuilderModule } from './modules/reports/report-builder';
import { FixedReportsModule } from './modules/reports/fixed-reports';
import { CustomerManifestsModule } from './modules/operations/customer-manifests';
import { OpsExtrasModule } from './modules/operations/ops-extras.module';
import { PartySettingsModule } from './modules/masters/party-settings';
import { PrismaModule } from './modules/prisma/prisma.service';
import { RatesModule } from './modules/rates/rates.module';
import { ShipmentsModule } from './modules/shipments/shipments.module';
import { AwbDocsModule } from './modules/shipments/awb-docs.module';
import { EInvoiceModule } from './modules/einvoice/einvoice.module';
import { TrackingModule } from './modules/tracking/tracking.module';
import { UsersModule } from './modules/users/users.module';
import { DrsModule } from './modules/drs/drs.module';
import { PickupsModule } from './modules/pickups/pickups.module';
import { StorageModule } from './modules/storage/storage.service';
import { TransfersModule } from './modules/transfers/transfers.module';
import { AccountsModule } from './modules/accounts/accounts.module';
import { PurchaseModule } from './modules/accounts/purchase.module';
import { CrmModule } from './modules/crm/crm.module';
import { PortalModule } from './modules/portal/portal.module';
import { ReportsModule } from './modules/reports/reports.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { DocsModule } from './modules/docs/docs.module';
import { CustomsModule } from './modules/customs/customs.module';
import { TallyModule } from './modules/tally/tally.module';
import { FieldModule } from './modules/field/field.module';
import { WalletModule } from './modules/wallet/wallet.module';

@Controller()
class HealthController {
  @Public()
  @Get('health')
  health() {
    return { ok: true };
  }
}

@Module({
  imports: [PrismaModule, AuthModule, UsersModule, MastersModule, CarriersModule, RatesModule, ShipmentsModule, TrackingModule, ManifestsModule, InvoicesModule, StorageModule, PickupsModule, DrsModule, TransfersModule, AccountsModule, PurchaseModule, CrmModule, PortalModule, ReportsModule, NotificationsModule, CustomsModule, TallyModule, FieldModule, WalletModule, BillingModule, VendorCostModule, ChargesModule, WeightRulesModule, AddressBookModule, AwbDocsModule, EInvoiceModule, SimpleMastersModule, FinanceModule, ReportBuilderModule, FixedReportsModule, OpsExtrasModule, CustomerManifestsModule, PartySettingsModule, AuditModule, DocsModule],
  controllers: [HealthController],
})
export class AppModule {}
