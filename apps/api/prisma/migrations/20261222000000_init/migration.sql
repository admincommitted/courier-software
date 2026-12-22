BEGIN TRY

BEGIN TRAN;

-- CreateSchema
IF NOT EXISTS (SELECT * FROM sys.schemas WHERE name = N'dbo') EXEC sp_executesql N'CREATE SCHEMA [dbo];';

-- CreateTable
CREATE TABLE [dbo].[Receipt] (
    [id] NVARCHAR(1000) NOT NULL,
    [receiptNo] NVARCHAR(1000) NOT NULL,
    [receiptDate] DATETIME2 NOT NULL,
    [companyId] NVARCHAR(1000) NOT NULL,
    [customerId] NVARCHAR(1000) NOT NULL,
    [amount] DECIMAL(12,2) NOT NULL,
    [tdsAmount] DECIMAL(12,2) NOT NULL CONSTRAINT [Receipt_tdsAmount_df] DEFAULT 0,
    [deductionAmount] DECIMAL(12,2) NOT NULL CONSTRAINT [Receipt_deductionAmount_df] DEFAULT 0,
    [roundOff] DECIMAL(12,2) NOT NULL CONSTRAINT [Receipt_roundOff_df] DEFAULT 0,
    [gatewayType] NVARCHAR(max),
    [chequeDate] DATETIME2,
    [against] NVARCHAR(max),
    [mode] NVARCHAR(1000) NOT NULL,
    [reference] NVARCHAR(max),
    [notes] NVARCHAR(max),
    [bankAccountId] NVARCHAR(max),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [Receipt_status_df] DEFAULT 'ACTIVE',
    [tallyExportedAt] DATETIME2,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Receipt_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Receipt_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Receipt_receiptNo_key] UNIQUE NONCLUSTERED ([receiptNo])
);

-- CreateTable
CREATE TABLE [dbo].[ReceiptAllocation] (
    [id] NVARCHAR(1000) NOT NULL,
    [receiptId] NVARCHAR(1000) NOT NULL,
    [invoiceId] NVARCHAR(1000) NOT NULL,
    [amount] DECIMAL(12,2) NOT NULL,
    CONSTRAINT [ReceiptAllocation_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [ReceiptAllocation_receiptId_invoiceId_key] UNIQUE NONCLUSTERED ([receiptId],[invoiceId])
);

-- CreateTable
CREATE TABLE [dbo].[CustomerNote] (
    [id] NVARCHAR(1000) NOT NULL,
    [noteNo] NVARCHAR(1000) NOT NULL,
    [kind] NVARCHAR(1000) NOT NULL,
    [noteDate] DATETIME2 NOT NULL,
    [companyId] NVARCHAR(1000) NOT NULL,
    [customerId] NVARCHAR(1000) NOT NULL,
    [invoiceId] NVARCHAR(1000),
    [reason] NVARCHAR(max) NOT NULL,
    [category] NVARCHAR(max),
    [awbNo] NVARCHAR(max),
    [mailSentAt] DATETIME2,
    [taxableAmount] DECIMAL(12,2) NOT NULL,
    [gstRate] DECIMAL(5,2) NOT NULL,
    [cgst] DECIMAL(12,2) NOT NULL,
    [sgst] DECIMAL(12,2) NOT NULL,
    [igst] DECIMAL(12,2) NOT NULL,
    [total] DECIMAL(12,2) NOT NULL,
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [CustomerNote_status_df] DEFAULT 'ACTIVE',
    [tallyExportedAt] DATETIME2,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [CustomerNote_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [CustomerNote_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CustomerNote_noteNo_key] UNIQUE NONCLUSTERED ([noteNo])
);

-- CreateTable
CREATE TABLE [dbo].[PurchaseBill] (
    [id] NVARCHAR(1000) NOT NULL,
    [vendorId] NVARCHAR(1000) NOT NULL,
    [companyId] NVARCHAR(1000) NOT NULL,
    [billNo] NVARCHAR(1000) NOT NULL,
    [billDate] DATETIME2 NOT NULL,
    [periodFrom] DATETIME2,
    [periodTo] DATETIME2,
    [taxableAmount] DECIMAL(12,2) NOT NULL,
    [gstAmount] DECIMAL(12,2) NOT NULL,
    [total] DECIMAL(12,2) NOT NULL,
    [notes] NVARCHAR(max),
    [dueDate] DATETIME2,
    [mawbNo] NVARCHAR(max),
    [grossWeight] DECIMAL(12,3),
    [goodsDescription] NVARCHAR(max),
    [jobNo] NVARCHAR(max),
    [subAgent] NVARCHAR(max),
    [shipperName] NVARCHAR(max),
    [flightNo] NVARCHAR(max),
    [portOfDeparture] NVARCHAR(max),
    [portOfArrival] NVARCHAR(max),
    [items] NVARCHAR(max),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [PurchaseBill_status_df] DEFAULT 'ACTIVE',
    [tallyExportedAt] DATETIME2,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [PurchaseBill_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [PurchaseBill_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [PurchaseBill_vendorId_billNo_key] UNIQUE NONCLUSTERED ([vendorId],[billNo])
);

-- CreateTable
CREATE TABLE [dbo].[PurchaseBillLine] (
    [id] NVARCHAR(1000) NOT NULL,
    [billId] NVARCHAR(1000) NOT NULL,
    [ref] NVARCHAR(max) NOT NULL,
    [shipmentId] NVARCHAR(1000),
    [billedWeight] DECIMAL(10,3),
    [billedAmount] DECIMAL(12,2) NOT NULL,
    [expectedAmount] DECIMAL(12,2),
    CONSTRAINT [PurchaseBillLine_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[VendorPayment] (
    [id] NVARCHAR(1000) NOT NULL,
    [paymentNo] NVARCHAR(1000) NOT NULL,
    [paymentDate] DATETIME2 NOT NULL,
    [vendorId] NVARCHAR(1000) NOT NULL,
    [companyId] NVARCHAR(1000) NOT NULL,
    [amount] DECIMAL(12,2) NOT NULL,
    [tdsAmount] DECIMAL(12,2) NOT NULL CONSTRAINT [VendorPayment_tdsAmount_df] DEFAULT 0,
    [mode] NVARCHAR(1000) NOT NULL,
    [reference] NVARCHAR(max),
    [notes] NVARCHAR(max),
    [bankAccountId] NVARCHAR(max),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [VendorPayment_status_df] DEFAULT 'ACTIVE',
    [tallyExportedAt] DATETIME2,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [VendorPayment_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [VendorPayment_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [VendorPayment_paymentNo_key] UNIQUE NONCLUSTERED ([paymentNo])
);

-- CreateTable
CREATE TABLE [dbo].[BankAccount] (
    [id] NVARCHAR(1000) NOT NULL,
    [companyId] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(max) NOT NULL,
    [accountNo] NVARCHAR(1000) NOT NULL,
    [ifsc] NVARCHAR(max),
    [branch] NVARCHAR(max),
    [openingBalance] DECIMAL(14,2) NOT NULL CONSTRAINT [BankAccount_openingBalance_df] DEFAULT 0,
    [openingDate] DATE NOT NULL,
    [active] BIT NOT NULL CONSTRAINT [BankAccount_active_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [BankAccount_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [BankAccount_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [BankAccount_companyId_accountNo_key] UNIQUE NONCLUSTERED ([companyId],[accountNo])
);

-- CreateTable
CREATE TABLE [dbo].[OpeningBalance] (
    [id] NVARCHAR(1000) NOT NULL,
    [party] NVARCHAR(max) NOT NULL,
    [customerId] NVARCHAR(1000),
    [vendorId] NVARCHAR(1000),
    [companyId] NVARCHAR(max) NOT NULL,
    [amount] DECIMAL(14,2) NOT NULL,
    [asOf] DATE NOT NULL,
    [notes] NVARCHAR(max),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [OpeningBalance_status_df] DEFAULT 'ACTIVE',
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [OpeningBalance_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [OpeningBalance_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[BankTransfer] (
    [id] NVARCHAR(1000) NOT NULL,
    [transferNo] NVARCHAR(1000) NOT NULL,
    [companyId] NVARCHAR(max) NOT NULL,
    [fromAccountId] NVARCHAR(max) NOT NULL,
    [toAccountId] NVARCHAR(max) NOT NULL,
    [amount] DECIMAL(14,2) NOT NULL,
    [transferDate] DATETIME2 NOT NULL,
    [notes] NVARCHAR(max),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [BankTransfer_status_df] DEFAULT 'ACTIVE',
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [BankTransfer_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [BankTransfer_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [BankTransfer_transferNo_key] UNIQUE NONCLUSTERED ([transferNo])
);

-- CreateTable
CREATE TABLE [dbo].[CustomerRefund] (
    [id] NVARCHAR(1000) NOT NULL,
    [refundNo] NVARCHAR(1000) NOT NULL,
    [customerId] NVARCHAR(1000) NOT NULL,
    [companyId] NVARCHAR(max) NOT NULL,
    [bankAccountId] NVARCHAR(max),
    [amount] DECIMAL(14,2) NOT NULL,
    [refundDate] DATETIME2 NOT NULL,
    [mode] NVARCHAR(1000) NOT NULL,
    [reference] NVARCHAR(max),
    [notes] NVARCHAR(max),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [CustomerRefund_status_df] DEFAULT 'ACTIVE',
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [CustomerRefund_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [CustomerRefund_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CustomerRefund_refundNo_key] UNIQUE NONCLUSTERED ([refundNo])
);

-- CreateTable
CREATE TABLE [dbo].[VendorNote] (
    [id] NVARCHAR(1000) NOT NULL,
    [noteNo] NVARCHAR(1000) NOT NULL,
    [kind] NVARCHAR(1000) NOT NULL,
    [noteDate] DATETIME2 NOT NULL,
    [vendorId] NVARCHAR(1000) NOT NULL,
    [companyId] NVARCHAR(max) NOT NULL,
    [billId] NVARCHAR(max),
    [reason] NVARCHAR(max) NOT NULL,
    [category] NVARCHAR(max),
    [awbNo] NVARCHAR(max),
    [taxableAmount] DECIMAL(12,2) NOT NULL,
    [gstRate] DECIMAL(5,2) NOT NULL,
    [cgst] DECIMAL(12,2) NOT NULL,
    [sgst] DECIMAL(12,2) NOT NULL,
    [igst] DECIMAL(12,2) NOT NULL,
    [total] DECIMAL(12,2) NOT NULL,
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [VendorNote_status_df] DEFAULT 'ACTIVE',
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [VendorNote_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [VendorNote_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [VendorNote_noteNo_key] UNIQUE NONCLUSTERED ([noteNo])
);

-- CreateTable
CREATE TABLE [dbo].[TallyExport] (
    [id] NVARCHAR(1000) NOT NULL,
    [companyId] NVARCHAR(1000) NOT NULL,
    [fromDate] DATETIME2 NOT NULL,
    [toDate] DATETIME2 NOT NULL,
    [onlyNew] BIT NOT NULL,
    [counts] NVARCHAR(max) NOT NULL,
    [xml] NVARCHAR(max) NOT NULL,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [TallyExport_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [TallyExport_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Ticket] (
    [id] NVARCHAR(1000) NOT NULL,
    [ticketNo] NVARCHAR(1000) NOT NULL,
    [customerId] NVARCHAR(1000),
    [shipmentId] NVARCHAR(1000),
    [category] NVARCHAR(1000) NOT NULL,
    [subType] NVARCHAR(max),
    [priority] NVARCHAR(1000) NOT NULL CONSTRAINT [Ticket_priority_df] DEFAULT 'MEDIUM',
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [Ticket_status_df] DEFAULT 'OPEN',
    [subject] NVARCHAR(max) NOT NULL,
    [description] NVARCHAR(max),
    [contactName] NVARCHAR(max),
    [contactPhone] NVARCHAR(max),
    [contactEmail] NVARCHAR(max),
    [assignedToId] NVARCHAR(1000),
    [dueAt] DATETIME2 NOT NULL,
    [resolvedAt] DATETIME2,
    [closedAt] DATETIME2,
    [resolution] NVARCHAR(max),
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Ticket_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Ticket_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Ticket_ticketNo_key] UNIQUE NONCLUSTERED ([ticketNo])
);

-- CreateTable
CREATE TABLE [dbo].[TicketComment] (
    [id] NVARCHAR(1000) NOT NULL,
    [ticketId] NVARCHAR(1000) NOT NULL,
    [userId] NVARCHAR(max),
    [userName] NVARCHAR(max),
    [body] NVARCHAR(max) NOT NULL,
    [internal] BIT NOT NULL CONSTRAINT [TicketComment_internal_df] DEFAULT 0,
    [system] BIT NOT NULL CONSTRAINT [TicketComment_system_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [TicketComment_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [TicketComment_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Inquiry] (
    [id] NVARCHAR(1000) NOT NULL,
    [inquiryNo] NVARCHAR(1000) NOT NULL,
    [source] NVARCHAR(1000) NOT NULL CONSTRAINT [Inquiry_source_df] DEFAULT 'PHONE',
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [Inquiry_status_df] DEFAULT 'NEW',
    [companyName] NVARCHAR(max) NOT NULL,
    [contactName] NVARCHAR(max) NOT NULL,
    [phone] NVARCHAR(max) NOT NULL,
    [email] NVARCHAR(max),
    [city] NVARCHAR(max),
    [state] NVARCHAR(max),
    [requirement] NVARCHAR(max),
    [destinations] NVARCHAR(max) NOT NULL,
    [monthlyShipments] INT,
    [monthlyWeightKg] DECIMAL(10,2),
    [expectedRevenue] DECIMAL(12,2),
    [quotedNote] NVARCHAR(max),
    [lostReason] NVARCHAR(max),
    [assignedToId] NVARCHAR(1000),
    [customerId] NVARCHAR(1000),
    [convertedAt] DATETIME2,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Inquiry_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Inquiry_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Inquiry_inquiryNo_key] UNIQUE NONCLUSTERED ([inquiryNo])
);

-- CreateTable
CREATE TABLE [dbo].[FollowUp] (
    [id] NVARCHAR(1000) NOT NULL,
    [inquiryId] NVARCHAR(1000),
    [customerId] NVARCHAR(1000),
    [ticketId] NVARCHAR(1000),
    [dueAt] DATETIME2 NOT NULL,
    [mode] NVARCHAR(1000) NOT NULL CONSTRAINT [FollowUp_mode_df] DEFAULT 'CALL',
    [purpose] NVARCHAR(max) NOT NULL,
    [assignedToId] NVARCHAR(1000) NOT NULL,
    [doneAt] DATETIME2,
    [outcome] NVARCHAR(max),
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [FollowUp_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [FollowUp_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Task] (
    [id] NVARCHAR(1000) NOT NULL,
    [title] NVARCHAR(max) NOT NULL,
    [description] NVARCHAR(max),
    [priority] NVARCHAR(1000) NOT NULL CONSTRAINT [Task_priority_df] DEFAULT 'MEDIUM',
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [Task_status_df] DEFAULT 'TODO',
    [dueAt] DATETIME2,
    [assignedToId] NVARCHAR(1000) NOT NULL,
    [doneAt] DATETIME2,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Task_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Task_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[CustomsEntry] (
    [id] NVARCHAR(1000) NOT NULL,
    [shipmentId] NVARCHAR(1000) NOT NULL,
    [form] NVARCHAR(1000) NOT NULL,
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [CustomsEntry_status_df] DEFAULT 'DRAFT',
    [batchId] NVARCHAR(1000),
    [invoiceNo] NVARCHAR(max),
    [invoiceDate] DATE,
    [currency] NVARCHAR(max) NOT NULL CONSTRAINT [CustomsEntry_currency_df] DEFAULT 'USD',
    [exchangeRate] DECIMAL(12,4) NOT NULL CONSTRAINT [CustomsEntry_exchangeRate_df] DEFAULT 1,
    [invoiceValueFc] DECIMAL(14,2) NOT NULL CONSTRAINT [CustomsEntry_invoiceValueFc_df] DEFAULT 0,
    [valueInr] DECIMAL(14,2) NOT NULL CONSTRAINT [CustomsEntry_valueInr_df] DEFAULT 0,
    [iec] NVARCHAR(max),
    [adCode] NVARCHAR(max),
    [gstin] NVARCHAR(max),
    [kycType] NVARCHAR(max),
    [kycNo] NVARCHAR(max),
    [taxStatus] NVARCHAR(1000) NOT NULL CONSTRAINT [CustomsEntry_taxStatus_df] DEFAULT 'NOT_APPLICABLE',
    [lutNo] NVARCHAR(max),
    [igstAmount] DECIMAL(12,2) NOT NULL CONSTRAINT [CustomsEntry_igstAmount_df] DEFAULT 0,
    [stateOfOrigin] NVARCHAR(max),
    [districtOfOrigin] NVARCHAR(max),
    [ecommerce] BIT NOT NULL CONSTRAINT [CustomsEntry_ecommerce_df] DEFAULT 0,
    [dutyAmount] DECIMAL(12,2) NOT NULL CONSTRAINT [CustomsEntry_dutyAmount_df] DEFAULT 0,
    [filedRef] NVARCHAR(max),
    [filedAt] DATETIME2,
    [clearedAt] DATETIME2,
    [holdReason] NVARCHAR(max),
    [remarks] NVARCHAR(max),
    [updatedById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [CustomsEntry_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [CustomsEntry_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CustomsEntry_shipmentId_key] UNIQUE NONCLUSTERED ([shipmentId])
);

-- CreateTable
CREATE TABLE [dbo].[CustomsBatch] (
    [id] NVARCHAR(1000) NOT NULL,
    [batchNo] NVARCHAR(1000) NOT NULL,
    [direction] NVARCHAR(max) NOT NULL,
    [port] NVARCHAR(max),
    [mawbNo] NVARCHAR(max),
    [flightNo] NVARCHAR(max),
    [flightDate] DATE,
    [manifestId] NVARCHAR(max),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [CustomsBatch_status_df] DEFAULT 'READY',
    [filedAt] DATETIME2,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [CustomsBatch_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [CustomsBatch_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CustomsBatch_batchNo_key] UNIQUE NONCLUSTERED ([batchNo])
);

-- CreateTable
CREATE TABLE [dbo].[FieldCash] (
    [id] NVARCHAR(1000) NOT NULL,
    [clientRef] NVARCHAR(1000) NOT NULL,
    [userId] NVARCHAR(1000) NOT NULL,
    [kind] NVARCHAR(1000) NOT NULL,
    [mode] NVARCHAR(1000) NOT NULL CONSTRAINT [FieldCash_mode_df] DEFAULT 'CASH',
    [amount] DECIMAL(12,2) NOT NULL,
    [awbNo] NVARCHAR(max),
    [pickupId] NVARCHAR(max),
    [drsItemId] NVARCHAR(max),
    [note] NVARCHAR(max),
    [handoverId] NVARCHAR(1000),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [FieldCash_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [FieldCash_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [FieldCash_clientRef_key] UNIQUE NONCLUSTERED ([clientRef])
);

-- CreateTable
CREATE TABLE [dbo].[CashHandover] (
    [id] NVARCHAR(1000) NOT NULL,
    [handoverNo] NVARCHAR(1000) NOT NULL,
    [userId] NVARCHAR(1000) NOT NULL,
    [amount] DECIMAL(12,2) NOT NULL,
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [CashHandover_status_df] DEFAULT 'PENDING',
    [receivedAmt] DECIMAL(12,2),
    [receivedById] NVARCHAR(max),
    [receivedAt] DATETIME2,
    [remarks] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [CashHandover_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [CashHandover_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CashHandover_handoverNo_key] UNIQUE NONCLUSTERED ([handoverNo])
);

-- CreateTable
CREATE TABLE [dbo].[InvoiceSeries] (
    [id] NVARCHAR(1000) NOT NULL,
    [companyId] NVARCHAR(1000) NOT NULL,
    [prefix] NVARCHAR(1000) NOT NULL,
    [suffix] NVARCHAR(max) NOT NULL CONSTRAINT [InvoiceSeries_suffix_df] DEFAULT '',
    [name] NVARCHAR(max),
    [code] NVARCHAR(max),
    [invoiceHead] NVARCHAR(max),
    [nextNo] INT NOT NULL CONSTRAINT [InvoiceSeries_nextNo_df] DEFAULT 1,
    [width] INT NOT NULL CONSTRAINT [InvoiceSeries_width_df] DEFAULT 5,
    [active] BIT NOT NULL CONSTRAINT [InvoiceSeries_active_df] DEFAULT 1,
    CONSTRAINT [InvoiceSeries_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [InvoiceSeries_companyId_prefix_key] UNIQUE NONCLUSTERED ([companyId],[prefix])
);

-- CreateTable
CREATE TABLE [dbo].[Invoice] (
    [id] NVARCHAR(1000) NOT NULL,
    [invoiceNo] NVARCHAR(1000) NOT NULL,
    [invoiceDate] DATETIME2 NOT NULL CONSTRAINT [Invoice_invoiceDate_df] DEFAULT CURRENT_TIMESTAMP,
    [companyId] NVARCHAR(1000) NOT NULL,
    [customerId] NVARCHAR(1000) NOT NULL,
    [periodFrom] DATETIME2 NOT NULL,
    [periodTo] DATETIME2 NOT NULL,
    [freight] DECIMAL(12,2) NOT NULL,
    [fuelSurcharge] DECIMAL(12,2) NOT NULL,
    [otherCharges] DECIMAL(12,2) NOT NULL,
    [discount] DECIMAL(12,2) NOT NULL CONSTRAINT [Invoice_discount_df] DEFAULT 0,
    [nonTaxableAmount] DECIMAL(12,2) NOT NULL CONSTRAINT [Invoice_nonTaxableAmount_df] DEFAULT 0,
    [taxableAmount] DECIMAL(12,2) NOT NULL,
    [gstRate] DECIMAL(5,2) NOT NULL,
    [cgst] DECIMAL(12,2) NOT NULL,
    [sgst] DECIMAL(12,2) NOT NULL,
    [igst] DECIMAL(12,2) NOT NULL,
    [taxMode] NVARCHAR(max) NOT NULL CONSTRAINT [Invoice_taxMode_df] DEFAULT 'GST',
    [roundOff] DECIMAL(12,2) NOT NULL CONSTRAINT [Invoice_roundOff_df] DEFAULT 0,
    [total] DECIMAL(12,2) NOT NULL,
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [Invoice_status_df] DEFAULT 'FINAL',
    [locked] BIT NOT NULL CONSTRAINT [Invoice_locked_df] DEFAULT 1,
    [tallyExportedAt] DATETIME2,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Invoice_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Invoice_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Invoice_invoiceNo_key] UNIQUE NONCLUSTERED ([invoiceNo])
);

-- CreateTable
CREATE TABLE [dbo].[EInvoice] (
    [id] NVARCHAR(1000) NOT NULL,
    [docType] NVARCHAR(max) NOT NULL,
    [invoiceId] NVARCHAR(1000),
    [noteId] NVARCHAR(1000),
    [status] NVARCHAR(max) NOT NULL,
    [mode] NVARCHAR(max) NOT NULL,
    [irn] NVARCHAR(1000),
    [ackNo] NVARCHAR(max),
    [ackDate] DATETIME2,
    [signedQrCode] NVARCHAR(max),
    [signedInvoice] NVARCHAR(max),
    [payload] NVARCHAR(max),
    [error] NVARCHAR(max),
    [cancelledAt] DATETIME2,
    [cancelReason] NVARCHAR(max),
    [cancelRemark] NVARCHAR(max),
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [EInvoice_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [EInvoice_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Bag] (
    [id] NVARCHAR(1000) NOT NULL,
    [bagNo] NVARCHAR(1000) NOT NULL,
    [hubId] NVARCHAR(1000) NOT NULL,
    [destination] NVARCHAR(max),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [Bag_status_df] DEFAULT 'OPEN',
    [weight] DECIMAL(10,3),
    [scaleWeight] DECIMAL(10,3),
    [scaleAt] DATETIME2,
    [sortingCode] NVARCHAR(max),
    [manifestId] NVARCHAR(1000),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Bag_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Bag_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Bag_bagNo_key] UNIQUE NONCLUSTERED ([bagNo])
);

-- CreateTable
CREATE TABLE [dbo].[Manifest] (
    [id] NVARCHAR(1000) NOT NULL,
    [manifestNo] NVARCHAR(1000) NOT NULL,
    [hubId] NVARCHAR(1000) NOT NULL,
    [vendorId] NVARCHAR(1000) NOT NULL,
    [mode] NVARCHAR(max) NOT NULL CONSTRAINT [Manifest_mode_df] DEFAULT 'AIR',
    [flightNo] NVARCHAR(max),
    [mawbNo] NVARCHAR(max),
    [runNo] NVARCHAR(max),
    [departureAt] DATETIME2,
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [Manifest_status_df] DEFAULT 'OPEN',
    [remarks] NVARCHAR(max),
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Manifest_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    [manifestDate] DATETIME2,
    [airline] NVARCHAR(max),
    [vehicleNo] NVARCHAR(max),
    [lineHaulVendorId] NVARCHAR(max),
    [forwarder] NVARCHAR(max),
    [iataAgent] NVARCHAR(max),
    [cdNo] NVARCHAR(max),
    [masterEdiBagNo] NVARCHAR(max),
    [destHubId] NVARCHAR(max),
    [destination] NVARCHAR(max),
    [arrivalAt] DATETIME2,
    [vendorWeight] DECIMAL(12,3),
    [noOfBoxes] INT,
    [dispatchedBy] NVARCHAR(max),
    [transporterCnote] NVARCHAR(max),
    [comment] NVARCHAR(max),
    [cdImagePath] NVARCHAR(max),
    [mawbImagePath] NVARCHAR(max),
    [companyId] NVARCHAR(max),
    [licenseNo] NVARCHAR(max),
    [manifestType] NVARCHAR(max),
    [awbServiceType] NVARCHAR(max),
    [apiManifestId] NVARCHAR(max),
    [unitValue] DECIMAL(12,2),
    [cflTotalWeight] DECIMAL(12,3),
    [cflTotalBags] INT,
    [cftEntryDate] DATETIME2,
    [volumeCapacity] DECIMAL(12,3),
    [weightCapacity] DECIMAL(12,3),
    CONSTRAINT [Manifest_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Manifest_manifestNo_key] UNIQUE NONCLUSTERED ([manifestNo])
);

-- CreateTable
CREATE TABLE [dbo].[ManifestCharge] (
    [id] NVARCHAR(1000) NOT NULL,
    [manifestId] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(max) NOT NULL,
    [amount] DECIMAL(12,2) NOT NULL,
    [gstPercent] DECIMAL(5,2) NOT NULL CONSTRAINT [ManifestCharge_gstPercent_df] DEFAULT 0,
    [remarks] NVARCHAR(max),
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ManifestCharge_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [ManifestCharge_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[CustomerManifest] (
    [id] NVARCHAR(1000) NOT NULL,
    [manifestNo] NVARCHAR(1000) NOT NULL,
    [customerId] NVARCHAR(1000) NOT NULL,
    [hubId] NVARCHAR(1000),
    [manifestDate] DATETIME2 NOT NULL CONSTRAINT [CustomerManifest_manifestDate_df] DEFAULT CURRENT_TIMESTAMP,
    [status] NVARCHAR(max) NOT NULL CONSTRAINT [CustomerManifest_status_df] DEFAULT 'SUBMITTED',
    [bags] INT NOT NULL CONSTRAINT [CustomerManifest_bags_df] DEFAULT 0,
    [vehicleNo] NVARCHAR(max),
    [remarks] NVARCHAR(max),
    [createdById] NVARCHAR(max),
    [receivedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [CustomerManifest_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [CustomerManifest_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CustomerManifest_manifestNo_key] UNIQUE NONCLUSTERED ([manifestNo])
);

-- CreateTable
CREATE TABLE [dbo].[CustomerManifestItem] (
    [id] NVARCHAR(1000) NOT NULL,
    [manifestId] NVARCHAR(1000) NOT NULL,
    [shipmentId] NVARCHAR(1000) NOT NULL,
    [receivedAt] DATETIME2,
    [receivedById] NVARCHAR(max),
    CONSTRAINT [CustomerManifestItem_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CustomerManifestItem_manifestId_shipmentId_key] UNIQUE NONCLUSTERED ([manifestId],[shipmentId])
);

-- CreateTable
CREATE TABLE [dbo].[Customer] (
    [id] NVARCHAR(1000) NOT NULL,
    [code] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(max) NOT NULL,
    [contactPerson] NVARCHAR(max),
    [email] NVARCHAR(max),
    [phone] NVARCHAR(max),
    [address] NVARCHAR(max),
    [city] NVARCHAR(max),
    [state] NVARCHAR(max),
    [pincode] NVARCHAR(max),
    [country] NVARCHAR(max) NOT NULL CONSTRAINT [Customer_country_df] DEFAULT 'IN',
    [gstin] NVARCHAR(max),
    [pan] NVARCHAR(max),
    [iec] NVARCHAR(max),
    [adCode] NVARCHAR(max),
    [lutNo] NVARCHAR(max),
    [lutValidTill] DATE,
    [tallyLedger] NVARCHAR(max),
    [creditLimit] DECIMAL(12,2) NOT NULL CONSTRAINT [Customer_creditLimit_df] DEFAULT 0,
    [walletEnabled] BIT NOT NULL CONSTRAINT [Customer_walletEnabled_df] DEFAULT 0,
    [walletBalance] DECIMAL(12,2) NOT NULL CONSTRAINT [Customer_walletBalance_df] DEFAULT 0,
    [walletLowAlert] DECIMAL(12,2) NOT NULL CONSTRAINT [Customer_walletLowAlert_df] DEFAULT 0,
    [settings] NVARCHAR(max) NOT NULL CONSTRAINT [Customer_settings_df] DEFAULT '{}',
    [billingCompanyId] NVARCHAR(1000),
    [accountCode] NVARCHAR(max),
    [customerType] NVARCHAR(max),
    [customerCategory] NVARCHAR(max),
    [parentCustomerId] NVARCHAR(max),
    [originHubId] NVARCHAR(max),
    [salesmanId] NVARCHAR(max),
    [currency] NVARCHAR(max) NOT NULL CONSTRAINT [Customer_currency_df] DEFAULT 'INR',
    [active] BIT NOT NULL CONSTRAINT [Customer_active_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Customer_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Customer_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Customer_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[Vendor] (
    [id] NVARCHAR(1000) NOT NULL,
    [code] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(max) NOT NULL,
    [carrierCode] NVARCHAR(max) NOT NULL CONSTRAINT [Vendor_carrierCode_df] DEFAULT 'manual',
    [tallyLedger] NVARCHAR(max),
    [settings] NVARCHAR(max) NOT NULL CONSTRAINT [Vendor_settings_df] DEFAULT '{}',
    [active] BIT NOT NULL CONSTRAINT [Vendor_active_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Vendor_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Vendor_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Vendor_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[Service] (
    [id] NVARCHAR(1000) NOT NULL,
    [code] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(max) NOT NULL,
    [vendorId] NVARCHAR(1000) NOT NULL,
    [carrierServiceCode] NVARCHAR(max),
    [credentialProfile] NVARCHAR(max),
    [mode] NVARCHAR(max) NOT NULL CONSTRAINT [Service_mode_df] DEFAULT 'AIR',
    [volumetricDivisor] INT NOT NULL CONSTRAINT [Service_volumetricDivisor_df] DEFAULT 5000,
    [weightRounding] DECIMAL(6,3) NOT NULL CONSTRAINT [Service_weightRounding_df] DEFAULT 0.5,
    [minWeightPerPiece] DECIMAL(10,3),
    [maxWeightPerPiece] DECIMAL(10,3),
    [maxPieces] INT,
    [autoBook] BIT NOT NULL CONSTRAINT [Service_autoBook_df] DEFAULT 0,
    [settings] NVARCHAR(max) NOT NULL CONSTRAINT [Service_settings_df] DEFAULT '{}',
    [active] BIT NOT NULL CONSTRAINT [Service_active_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Service_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Service_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Service_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[Zone] (
    [id] NVARCHAR(1000) NOT NULL,
    [code] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(max) NOT NULL,
    CONSTRAINT [Zone_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Zone_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[ZoneCountry] (
    [zoneId] NVARCHAR(1000) NOT NULL,
    [countryCode] NVARCHAR(1000) NOT NULL,
    CONSTRAINT [ZoneCountry_pkey] PRIMARY KEY CLUSTERED ([zoneId],[countryCode])
);

-- CreateTable
CREATE TABLE [dbo].[FuelSurcharge] (
    [id] NVARCHAR(1000) NOT NULL,
    [vendorId] NVARCHAR(1000) NOT NULL,
    [percent] DECIMAL(6,2) NOT NULL,
    [effectiveFrom] DATETIME2 NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [FuelSurcharge_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [FuelSurcharge_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[FscRule] (
    [id] NVARCHAR(1000) NOT NULL,
    [side] NVARCHAR(1000) NOT NULL,
    [customerId] NVARCHAR(max),
    [serviceId] NVARCHAR(max),
    [vendorId] NVARCHAR(max),
    [percent] DECIMAL(6,2) NOT NULL,
    [effectiveFrom] DATETIME2 NOT NULL,
    [effectiveTo] DATETIME2,
    [active] BIT NOT NULL CONSTRAINT [FscRule_active_df] DEFAULT 1,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [FscRule_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [FscRule_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[AddressBook] (
    [id] NVARCHAR(1000) NOT NULL,
    [customerId] NVARCHAR(1000) NOT NULL,
    [kind] NVARCHAR(1000) NOT NULL,
    [code] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(1000) NOT NULL,
    [company] NVARCHAR(max),
    [phone] NVARCHAR(max) NOT NULL,
    [email] NVARCHAR(max),
    [line1] NVARCHAR(max) NOT NULL,
    [line2] NVARCHAR(max),
    [city] NVARCHAR(max) NOT NULL,
    [state] NVARCHAR(max),
    [pincode] NVARCHAR(max),
    [country] NVARCHAR(max) NOT NULL CONSTRAINT [AddressBook_country_df] DEFAULT 'IN',
    [taxId] NVARCHAR(max),
    [kycType] NVARCHAR(max),
    [kycNumber] NVARCHAR(max),
    [kycFile] NVARCHAR(max),
    [useCount] INT NOT NULL CONSTRAINT [AddressBook_useCount_df] DEFAULT 0,
    [lastUsedAt] DATETIME2,
    [active] BIT NOT NULL CONSTRAINT [AddressBook_active_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [AddressBook_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [AddressBook_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [AddressBook_customerId_kind_code_key] UNIQUE NONCLUSTERED ([customerId],[kind],[code])
);

-- CreateTable
CREATE TABLE [dbo].[Pincode] (
    [id] NVARCHAR(1000) NOT NULL,
    [country] NVARCHAR(1000) NOT NULL CONSTRAINT [Pincode_country_df] DEFAULT 'IN',
    [pincode] NVARCHAR(1000) NOT NULL,
    [city] NVARCHAR(max) NOT NULL,
    [state] NVARCHAR(max),
    [hubCode] NVARCHAR(max),
    [oda] BIT NOT NULL CONSTRAINT [Pincode_oda_df] DEFAULT 0,
    [serviceable] BIT NOT NULL CONSTRAINT [Pincode_serviceable_df] DEFAULT 1,
    [code] NVARCHAR(max),
    [district] NVARCHAR(max),
    [brandingPickup] BIT NOT NULL CONSTRAINT [Pincode_brandingPickup_df] DEFAULT 0,
    [brandingDelivery] BIT NOT NULL CONSTRAINT [Pincode_brandingDelivery_df] DEFAULT 0,
    [zoneCodes] NVARCHAR(max),
    [active] BIT NOT NULL CONSTRAINT [Pincode_active_df] DEFAULT 1,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Pincode_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Pincode_country_pincode_key] UNIQUE NONCLUSTERED ([country],[pincode])
);

-- CreateTable
CREATE TABLE [dbo].[MasterRecord] (
    [id] NVARCHAR(1000) NOT NULL,
    [type] NVARCHAR(1000) NOT NULL,
    [code] NVARCHAR(1000),
    [name] NVARCHAR(1000) NOT NULL,
    [active] BIT NOT NULL CONSTRAINT [MasterRecord_active_df] DEFAULT 1,
    [data] NVARCHAR(max) NOT NULL CONSTRAINT [MasterRecord_data_df] DEFAULT '{}',
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [MasterRecord_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [MasterRecord_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[MasterTrackingEvent] (
    [id] NVARCHAR(1000) NOT NULL,
    [masterNo] NVARCHAR(1000) NOT NULL,
    [eventAt] DATETIME2 NOT NULL,
    [description] NVARCHAR(max) NOT NULL,
    [location] NVARCHAR(max),
    [awbCount] INT NOT NULL CONSTRAINT [MasterTrackingEvent_awbCount_df] DEFAULT 0,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [MasterTrackingEvent_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [MasterTrackingEvent_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[NotificationTemplate] (
    [id] NVARCHAR(1000) NOT NULL,
    [event] NVARCHAR(1000) NOT NULL,
    [channel] NVARCHAR(1000) NOT NULL,
    [recipient] NVARCHAR(1000) NOT NULL,
    [active] BIT NOT NULL CONSTRAINT [NotificationTemplate_active_df] DEFAULT 0,
    [subject] NVARCHAR(max),
    [body] NVARCHAR(max) NOT NULL,
    [providerTemplateId] NVARCHAR(max),
    [updatedAt] DATETIME2 NOT NULL,
    [updatedById] NVARCHAR(max),
    CONSTRAINT [NotificationTemplate_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [NotificationTemplate_event_channel_recipient_key] UNIQUE NONCLUSTERED ([event],[channel],[recipient])
);

-- CreateTable
CREATE TABLE [dbo].[Notification] (
    [id] NVARCHAR(1000) NOT NULL,
    [event] NVARCHAR(max) NOT NULL,
    [channel] NVARCHAR(1000) NOT NULL,
    [recipient] NVARCHAR(max) NOT NULL,
    [to] NVARCHAR(max) NOT NULL,
    [subject] NVARCHAR(max),
    [body] NVARCHAR(max) NOT NULL,
    [params] NVARCHAR(max),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [Notification_status_df] DEFAULT 'QUEUED',
    [error] NVARCHAR(max),
    [attempts] INT NOT NULL CONSTRAINT [Notification_attempts_df] DEFAULT 0,
    [nextAttemptAt] DATETIME2 NOT NULL CONSTRAINT [Notification_nextAttemptAt_df] DEFAULT CURRENT_TIMESTAMP,
    [providerRef] NVARCHAR(max),
    [dedupeKey] NVARCHAR(1000) NOT NULL,
    [templateId] NVARCHAR(max),
    [shipmentId] NVARCHAR(1000),
    [customerId] NVARCHAR(1000),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Notification_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [sentAt] DATETIME2,
    CONSTRAINT [Notification_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Notification_dedupeKey_key] UNIQUE NONCLUSTERED ([dedupeKey])
);

-- CreateTable
CREATE TABLE [dbo].[NotificationCursor] (
    [key] NVARCHAR(1000) NOT NULL,
    [at] DATETIME2 NOT NULL,
    CONSTRAINT [NotificationCursor_pkey] PRIMARY KEY CLUSTERED ([key])
);

-- CreateTable
CREATE TABLE [dbo].[PickupRequest] (
    [id] NVARCHAR(1000) NOT NULL,
    [pickupNo] NVARCHAR(1000) NOT NULL,
    [customerId] NVARCHAR(1000) NOT NULL,
    [hubId] NVARCHAR(1000) NOT NULL,
    [contactName] NVARCHAR(max) NOT NULL,
    [phone] NVARCHAR(max) NOT NULL,
    [address] NVARCHAR(max) NOT NULL,
    [pickupDate] DATETIME2 NOT NULL,
    [timeSlot] NVARCHAR(max),
    [pieces] INT NOT NULL CONSTRAINT [PickupRequest_pieces_df] DEFAULT 1,
    [weight] DECIMAL(10,3),
    [remarks] NVARCHAR(max),
    [priority] BIT NOT NULL CONSTRAINT [PickupRequest_priority_df] DEFAULT 0,
    [tokenNo] NVARCHAR(max),
    [commitId] NVARCHAR(max),
    [poNumber] NVARCHAR(max),
    [estimateNo] NVARCHAR(max),
    [serviceCode] NVARCHAR(max),
    [boxes] NVARCHAR(max),
    [dockets] INT,
    [amount] DECIMAL(12,2),
    [awbsReceived] INT,
    [pcsReceived] INT,
    [volWeight] DECIMAL(10,3),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [PickupRequest_status_df] DEFAULT 'PENDING',
    [statusReason] NVARCHAR(max),
    [pickupSheetId] NVARCHAR(1000),
    [pickedAt] DATETIME2,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [PickupRequest_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [PickupRequest_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [PickupRequest_pickupNo_key] UNIQUE NONCLUSTERED ([pickupNo])
);

-- CreateTable
CREATE TABLE [dbo].[PickupSheet] (
    [id] NVARCHAR(1000) NOT NULL,
    [sheetNo] NVARCHAR(1000) NOT NULL,
    [hubId] NVARCHAR(1000) NOT NULL,
    [assignedToId] NVARCHAR(1000) NOT NULL,
    [date] DATETIME2 NOT NULL,
    [routeName] NVARCHAR(max),
    [routeCode] NVARCHAR(max),
    [vehicleNo] NVARCHAR(max),
    [vehicleDetail] NVARCHAR(max),
    [driverName] NVARCHAR(max),
    [controllerId] NVARCHAR(max),
    [remarks] NVARCHAR(max),
    [closed] BIT NOT NULL CONSTRAINT [PickupSheet_closed_df] DEFAULT 0,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [PickupSheet_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [PickupSheet_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [PickupSheet_sheetNo_key] UNIQUE NONCLUSTERED ([sheetNo])
);

-- CreateTable
CREATE TABLE [dbo].[Drs] (
    [id] NVARCHAR(1000) NOT NULL,
    [drsNo] NVARCHAR(1000) NOT NULL,
    [hubId] NVARCHAR(1000) NOT NULL,
    [deliveryBoyId] NVARCHAR(1000) NOT NULL,
    [date] DATETIME2 NOT NULL,
    [vehicleNo] NVARCHAR(max),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [Drs_status_df] DEFAULT 'OPEN',
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Drs_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Drs_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Drs_drsNo_key] UNIQUE NONCLUSTERED ([drsNo])
);

-- CreateTable
CREATE TABLE [dbo].[DrsItem] (
    [id] NVARCHAR(1000) NOT NULL,
    [drsId] NVARCHAR(1000) NOT NULL,
    [shipmentId] NVARCHAR(1000) NOT NULL,
    [result] NVARCHAR(1000) NOT NULL CONSTRAINT [DrsItem_result_df] DEFAULT 'PENDING',
    [receiverName] NVARCHAR(max),
    [relation] NVARCHAR(max),
    [reason] NVARCHAR(max),
    [podPath] NVARCHAR(max),
    [otp] NVARCHAR(max),
    [updatedById] NVARCHAR(max),
    [resultAt] DATETIME2,
    CONSTRAINT [DrsItem_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [DrsItem_drsId_shipmentId_key] UNIQUE NONCLUSTERED ([drsId],[shipmentId])
);

-- CreateTable
CREATE TABLE [dbo].[TransferManifest] (
    [id] NVARCHAR(1000) NOT NULL,
    [transferNo] NVARCHAR(1000) NOT NULL,
    [fromHubId] NVARCHAR(1000) NOT NULL,
    [toHubId] NVARCHAR(1000) NOT NULL,
    [vehicleNo] NVARCHAR(max),
    [driverName] NVARCHAR(max),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [TransferManifest_status_df] DEFAULT 'OPEN',
    [dispatchedAt] DATETIME2,
    [receivedAt] DATETIME2,
    [remarks] NVARCHAR(max),
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [TransferManifest_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [TransferManifest_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [TransferManifest_transferNo_key] UNIQUE NONCLUSTERED ([transferNo])
);

-- CreateTable
CREATE TABLE [dbo].[TransferItem] (
    [id] NVARCHAR(1000) NOT NULL,
    [transferId] NVARCHAR(1000) NOT NULL,
    [shipmentId] NVARCHAR(1000) NOT NULL,
    [receivedAt] DATETIME2,
    [receivedById] NVARCHAR(max),
    CONSTRAINT [TransferItem_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [TransferItem_transferId_shipmentId_key] UNIQUE NONCLUSTERED ([transferId],[shipmentId])
);

-- CreateTable
CREATE TABLE [dbo].[Company] (
    [id] NVARCHAR(1000) NOT NULL,
    [code] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(max) NOT NULL,
    [gstin] NVARCHAR(max),
    [pan] NVARCHAR(max),
    [address] NVARCHAR(max),
    [state] NVARCHAR(max) NOT NULL,
    [stateCode] NVARCHAR(max),
    [bankName] NVARCHAR(max),
    [bankAccNo] NVARCHAR(max),
    [bankIfsc] NVARCHAR(max),
    [email] NVARCHAR(max),
    [phone] NVARCHAR(max),
    [website] NVARCHAR(max),
    [city] NVARCHAR(max),
    [pincode] NVARCHAR(max),
    [cin] NVARCHAR(max),
    [sacCode] NVARCHAR(max),
    [customsSettings] NVARCHAR(max) NOT NULL CONSTRAINT [Company_customsSettings_df] DEFAULT '{}',
    [tallySettings] NVARCHAR(max) NOT NULL CONSTRAINT [Company_tallySettings_df] DEFAULT '{}',
    [einvoiceSettings] NVARCHAR(max) NOT NULL CONSTRAINT [Company_einvoiceSettings_df] DEFAULT '{}',
    [active] BIT NOT NULL CONSTRAINT [Company_active_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Company_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Company_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Company_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[Hub] (
    [id] NVARCHAR(1000) NOT NULL,
    [code] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(max) NOT NULL,
    [city] NVARCHAR(max),
    [country] NVARCHAR(max) NOT NULL CONSTRAINT [Hub_country_df] DEFAULT 'IN',
    [type] NVARCHAR(max),
    [contractHead] NVARCHAR(max),
    [phone] NVARCHAR(max),
    [email] NVARCHAR(max),
    [address] NVARCHAR(max),
    [state] NVARCHAR(max),
    [stateCode] NVARCHAR(max),
    [airportCode] NVARCHAR(max),
    [airportName] NVARCHAR(max),
    [trackingName] NVARCHAR(max),
    [isDestination] BIT NOT NULL CONSTRAINT [Hub_isDestination_df] DEFAULT 0,
    [cashAwbRange] NVARCHAR(max),
    [otherAwbRange] NVARCHAR(max),
    [companyId] NVARCHAR(max),
    [active] BIT NOT NULL CONSTRAINT [Hub_active_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Hub_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [Hub_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Hub_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[Role] (
    [id] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(1000) NOT NULL,
    [description] NVARCHAR(max),
    [permissions] NVARCHAR(max) NOT NULL,
    [system] BIT NOT NULL CONSTRAINT [Role_system_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Role_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Role_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Role_name_key] UNIQUE NONCLUSTERED ([name])
);

-- CreateTable
CREATE TABLE [dbo].[User] (
    [id] NVARCHAR(1000) NOT NULL,
    [email] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(max) NOT NULL,
    [phone] NVARCHAR(max),
    [passwordHash] NVARCHAR(max) NOT NULL,
    [roleId] NVARCHAR(1000) NOT NULL,
    [active] BIT NOT NULL CONSTRAINT [User_active_df] DEFAULT 1,
    [validTill] DATETIME2,
    [customerId] NVARCHAR(1000),
    [lastLoginAt] DATETIME2,
    [lastLogoutAt] DATETIME2,
    [companyId] NVARCHAR(max),
    [birthDate] DATE,
    [joiningDate] DATE,
    [kycType] NVARCHAR(max),
    [kycNo] NVARCHAR(max),
    [kycDocPath] NVARCHAR(max),
    [photoPath] NVARCHAR(max),
    [onLeave] BIT NOT NULL CONSTRAINT [User_onLeave_df] DEFAULT 0,
    [awbServiceTypes] NVARCHAR(max) NOT NULL CONSTRAINT [User_awbServiceTypes_df] DEFAULT '[]',
    [extraPermissions] NVARCHAR(max) NOT NULL CONSTRAINT [User_extraPermissions_df] DEFAULT '[]',
    [deniedPermissions] NVARCHAR(max) NOT NULL CONSTRAINT [User_deniedPermissions_df] DEFAULT '[]',
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [User_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [User_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [User_email_key] UNIQUE NONCLUSTERED ([email])
);

-- CreateTable
CREATE TABLE [dbo].[UserHub] (
    [userId] NVARCHAR(1000) NOT NULL,
    [hubId] NVARCHAR(1000) NOT NULL,
    CONSTRAINT [UserHub_pkey] PRIMARY KEY CLUSTERED ([userId],[hubId])
);

-- CreateTable
CREATE TABLE [dbo].[RateContract] (
    [id] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(max) NOT NULL,
    [kind] NVARCHAR(1000) NOT NULL,
    [customerId] NVARCHAR(1000),
    [vendorId] NVARCHAR(1000),
    [serviceId] NVARCHAR(1000) NOT NULL,
    [destZoneId] NVARCHAR(1000) NOT NULL,
    [basis] NVARCHAR(1000) NOT NULL CONSTRAINT [RateContract_basis_df] DEFAULT 'WEIGHT',
    [docType] NVARCHAR(max) NOT NULL CONSTRAINT [RateContract_docType_df] DEFAULT 'ALL',
    [currency] NVARCHAR(max) NOT NULL CONSTRAINT [RateContract_currency_df] DEFAULT 'INR',
    [minFreight] DECIMAL(12,2) NOT NULL CONSTRAINT [RateContract_minFreight_df] DEFAULT 0,
    [fscPercent] DECIMAL(6,2),
    [effectiveFrom] DATETIME2 NOT NULL,
    [effectiveTo] DATETIME2,
    [active] BIT NOT NULL CONSTRAINT [RateContract_active_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [RateContract_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    [productCode] NVARCHAR(max),
    [originHubId] NVARCHAR(max),
    [originZoneId] NVARCHAR(max),
    [originStates] NVARCHAR(max),
    [destStates] NVARCHAR(max),
    [destCities] NVARCHAR(max),
    [destPincodes] NVARCHAR(max),
    [destHubCode] NVARCHAR(max),
    [contractType] NVARCHAR(max),
    [weightUnit] NVARCHAR(max) NOT NULL CONSTRAINT [RateContract_weightUnit_df] DEFAULT 'KG',
    [calcMethod] NVARCHAR(max),
    [tatDays] INT,
    [airline] NVARCHAR(max),
    [flightNo] NVARCHAR(max),
    [incoterm] NVARCHAR(max),
    [remarks] NVARCHAR(max),
    [notes] NVARCHAR(max),
    CONSTRAINT [RateContract_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[RateSlab] (
    [id] NVARCHAR(1000) NOT NULL,
    [contractId] NVARCHAR(1000) NOT NULL,
    [fromWeight] DECIMAL(10,3) NOT NULL,
    [toWeight] DECIMAL(10,3) NOT NULL,
    [type] NVARCHAR(1000) NOT NULL,
    [rate] DECIMAL(12,2) NOT NULL,
    [step] DECIMAL(6,3) NOT NULL CONSTRAINT [RateSlab_step_df] DEFAULT 0.5,
    CONSTRAINT [RateSlab_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[WeightRule] (
    [id] NVARCHAR(1000) NOT NULL,
    [customerId] NVARCHAR(1000),
    [serviceId] NVARCHAR(1000),
    [docType] NVARCHAR(max) NOT NULL CONSTRAINT [WeightRule_docType_df] DEFAULT 'ALL',
    [volumetricDivisor] INT,
    [rounding] DECIMAL(6,3),
    [multiplier] DECIMAL(6,3) NOT NULL CONSTRAINT [WeightRule_multiplier_df] DEFAULT 1,
    [volDiscountPercent] DECIMAL(5,2) NOT NULL CONSTRAINT [WeightRule_volDiscountPercent_df] DEFAULT 0,
    [halfWeight] BIT NOT NULL CONSTRAINT [WeightRule_halfWeight_df] DEFAULT 0,
    [lineWise] BIT NOT NULL CONSTRAINT [WeightRule_lineWise_df] DEFAULT 0,
    [minWeight] DECIMAL(10,3),
    [active] BIT NOT NULL CONSTRAINT [WeightRule_active_df] DEFAULT 1,
    [note] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [WeightRule_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [WeightRule_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[ChargeMaster] (
    [id] NVARCHAR(1000) NOT NULL,
    [code] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(max) NOT NULL,
    [basis] NVARCHAR(max) NOT NULL CONSTRAINT [ChargeMaster_basis_df] DEFAULT 'FIXED',
    [defaultAmount] DECIMAL(12,2) NOT NULL CONSTRAINT [ChargeMaster_defaultAmount_df] DEFAULT 0,
    [applyFsc] BIT NOT NULL CONSTRAINT [ChargeMaster_applyFsc_df] DEFAULT 0,
    [taxable] BIT NOT NULL CONSTRAINT [ChargeMaster_taxable_df] DEFAULT 1,
    [active] BIT NOT NULL CONSTRAINT [ChargeMaster_active_df] DEFAULT 1,
    [sortOrder] INT NOT NULL CONSTRAINT [ChargeMaster_sortOrder_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ChargeMaster_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [sac] NVARCHAR(max),
    [applyFscPurchase] BIT NOT NULL CONSTRAINT [ChargeMaster_applyFscPurchase_df] DEFAULT 0,
    [isManual] BIT NOT NULL CONSTRAINT [ChargeMaster_isManual_df] DEFAULT 0,
    [isDefault] BIT NOT NULL CONSTRAINT [ChargeMaster_isDefault_df] DEFAULT 0,
    [customerOptional] BIT NOT NULL CONSTRAINT [ChargeMaster_customerOptional_df] DEFAULT 0,
    [vendorOptional] BIT NOT NULL CONSTRAINT [ChargeMaster_vendorOptional_df] DEFAULT 0,
    [specialService] BIT NOT NULL CONSTRAINT [ChargeMaster_specialService_df] DEFAULT 0,
    [editableName] BIT NOT NULL CONSTRAINT [ChargeMaster_editableName_df] DEFAULT 0,
    [hideInInvoice] BIT NOT NULL CONSTRAINT [ChargeMaster_hideInInvoice_df] DEFAULT 0,
    [showOnAwb] BIT NOT NULL CONSTRAINT [ChargeMaster_showOnAwb_df] DEFAULT 1,
    [showInDutyInvoice] BIT NOT NULL CONSTRAINT [ChargeMaster_showInDutyInvoice_df] DEFAULT 0,
    [drsAttemptCharge] BIT NOT NULL CONSTRAINT [ChargeMaster_drsAttemptCharge_df] DEFAULT 0,
    CONSTRAINT [ChargeMaster_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [ChargeMaster_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[ContractCharge] (
    [id] NVARCHAR(1000) NOT NULL,
    [contractId] NVARCHAR(1000) NOT NULL,
    [code] NVARCHAR(max) NOT NULL,
    [name] NVARCHAR(max) NOT NULL,
    [basis] NVARCHAR(max) NOT NULL CONSTRAINT [ContractCharge_basis_df] DEFAULT 'FIXED',
    [amount] DECIMAL(12,2) NOT NULL,
    [applyFsc] BIT NOT NULL CONSTRAINT [ContractCharge_applyFsc_df] DEFAULT 0,
    CONSTRAINT [ContractCharge_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[SpotRateRequest] (
    [id] NVARCHAR(1000) NOT NULL,
    [requestNo] NVARCHAR(1000) NOT NULL,
    [customerId] NVARCHAR(1000) NOT NULL,
    [serviceId] NVARCHAR(max),
    [destCountry] NVARCHAR(max) NOT NULL,
    [destPincode] NVARCHAR(max),
    [destCity] NVARCHAR(max),
    [destState] NVARCHAR(max),
    [docType] NVARCHAR(max) NOT NULL CONSTRAINT [SpotRateRequest_docType_df] DEFAULT 'NDOX',
    [pieces] INT NOT NULL,
    [actualWeight] DECIMAL(10,3) NOT NULL,
    [volumetricWeight] DECIMAL(10,3) NOT NULL CONSTRAINT [SpotRateRequest_volumetricWeight_df] DEFAULT 0,
    [chargeableWeight] DECIMAL(10,3) NOT NULL,
    [dimensions] NVARCHAR(max),
    [requiredTotal] DECIMAL(12,2),
    [remarks] NVARCHAR(max),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [SpotRateRequest_status_df] DEFAULT 'REQUESTED',
    [freightPerKg] DECIMAL(12,2),
    [fscPercent] DECIMAL(5,2),
    [gstPercent] DECIMAL(5,2),
    [otherCharges] DECIMAL(12,2),
    [quotedTotal] DECIMAL(12,2),
    [purchaseTotal] DECIMAL(12,2),
    [validTill] DATETIME2,
    [quoteNote] NVARCHAR(max),
    [quotedById] NVARCHAR(max),
    [quotedAt] DATETIME2,
    [decidedAt] DATETIME2,
    [shipmentId] NVARCHAR(1000),
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [SpotRateRequest_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [SpotRateRequest_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [SpotRateRequest_requestNo_key] UNIQUE NONCLUSTERED ([requestNo])
);

-- CreateTable
CREATE TABLE [dbo].[VendorComparison] (
    [id] NVARCHAR(1000) NOT NULL,
    [kind] NVARCHAR(1000) NOT NULL,
    [referenceNo] NVARCHAR(max) NOT NULL,
    [vendorId] NVARCHAR(max),
    [notes] NVARCHAR(max),
    [lines] NVARCHAR(max) NOT NULL,
    [summary] NVARCHAR(max) NOT NULL,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [VendorComparison_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [VendorComparison_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[AwbSeries] (
    [id] NVARCHAR(1000) NOT NULL,
    [prefix] NVARCHAR(1000) NOT NULL,
    [nextNo] INT NOT NULL CONSTRAINT [AwbSeries_nextNo_df] DEFAULT 1,
    [width] INT NOT NULL CONSTRAINT [AwbSeries_width_df] DEFAULT 8,
    CONSTRAINT [AwbSeries_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [AwbSeries_prefix_key] UNIQUE NONCLUSTERED ([prefix])
);

-- CreateTable
CREATE TABLE [dbo].[Shipment] (
    [id] NVARCHAR(1000) NOT NULL,
    [awbNo] NVARCHAR(1000) NOT NULL,
    [bookingDate] DATETIME2 NOT NULL CONSTRAINT [Shipment_bookingDate_df] DEFAULT CURRENT_TIMESTAMP,
    [customerId] NVARCHAR(1000) NOT NULL,
    [serviceId] NVARCHAR(1000) NOT NULL,
    [hubId] NVARCHAR(1000),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [Shipment_status_df] DEFAULT 'BOOKED',
    [onHold] BIT NOT NULL CONSTRAINT [Shipment_onHold_df] DEFAULT 0,
    [holdReason] NVARCHAR(max),
    [heldAt] DATETIME2,
    [heldById] NVARCHAR(max),
    [cancelReason] NVARCHAR(max),
    [cancelledAt] DATETIME2,
    [cancelledById] NVARCHAR(max),
    [docType] NVARCHAR(max) NOT NULL CONSTRAINT [Shipment_docType_df] DEFAULT 'NDOX',
    [referenceNo] NVARCHAR(max),
    [shipper] NVARCHAR(max) NOT NULL,
    [consignee] NVARCHAR(max) NOT NULL,
    [originCountry] NVARCHAR(max) NOT NULL CONSTRAINT [Shipment_originCountry_df] DEFAULT 'IN',
    [destCountry] NVARCHAR(max) NOT NULL,
    [destCity] NVARCHAR(max),
    [destPincode] NVARCHAR(max),
    [pieces] INT NOT NULL,
    [actualWeight] DECIMAL(10,3) NOT NULL,
    [volumetricWeight] DECIMAL(10,3) NOT NULL,
    [chargeableWeight] DECIMAL(10,3) NOT NULL,
    [consignerWeight] DECIMAL(10,3),
    [addWeight] DECIMAL(10,3),
    [weightOverride] NVARCHAR(max),
    [weightBasis] NVARCHAR(max),
    [declaredValue] DECIMAL(12,2) NOT NULL CONSTRAINT [Shipment_declaredValue_df] DEFAULT 0,
    [currency] NVARCHAR(max) NOT NULL CONSTRAINT [Shipment_currency_df] DEFAULT 'INR',
    [contents] NVARCHAR(max),
    [companyId] NVARCHAR(max),
    [forwardingNo2] NVARCHAR(max),
    [forwardingNo3] NVARCHAR(max),
    [mawbNo] NVARCHAR(max),
    [commercialInvoiceNo] NVARCHAR(max),
    [commercialInvoiceDate] DATE,
    [ewayBillNo] NVARCHAR(max),
    [salesmanId] NVARCHAR(max),
    [poNumber] NVARCHAR(max),
    [projectCode] NVARCHAR(max),
    [productCode] NVARCHAR(max),
    [dispatchType] NVARCHAR(max),
    [insuranceBy] NVARCHAR(max),
    [expectedDeliveryAt] DATETIME2,
    [tatDays] INT,
    [costVendorId] NVARCHAR(max),
    [remarks] NVARCHAR(max),
    [codAmount] DECIMAL(12,2),
    [insuredValue] DECIMAL(12,2),
    [isOda] BIT NOT NULL CONSTRAINT [Shipment_isOda_df] DEFAULT 0,
    [pickupAt] DATETIME2,
    [alertEmails] NVARCHAR(max),
    [appointmentAt] DATETIME2,
    [bookingExtra] NVARCHAR(max),
    [materials] NVARCHAR(max),
    [exportType] NVARCHAR(max),
    [csbForm] NVARCHAR(max),
    [incoterm] NVARCHAR(max),
    [exportReason] NVARCHAR(max),
    [igstPaid] BIT NOT NULL CONSTRAINT [Shipment_igstPaid_df] DEFAULT 0,
    [paymentMode] NVARCHAR(max) NOT NULL CONSTRAINT [Shipment_paymentMode_df] DEFAULT 'CREDIT',
    [freight] DECIMAL(12,2) NOT NULL CONSTRAINT [Shipment_freight_df] DEFAULT 0,
    [fuelSurcharge] DECIMAL(12,2) NOT NULL CONSTRAINT [Shipment_fuelSurcharge_df] DEFAULT 0,
    [otherCharges] DECIMAL(12,2) NOT NULL CONSTRAINT [Shipment_otherCharges_df] DEFAULT 0,
    [discount] DECIMAL(12,2) NOT NULL CONSTRAINT [Shipment_discount_df] DEFAULT 0,
    [nonTaxableAmount] DECIMAL(12,2) NOT NULL CONSTRAINT [Shipment_nonTaxableAmount_df] DEFAULT 0,
    [taxableAmount] DECIMAL(12,2) NOT NULL CONSTRAINT [Shipment_taxableAmount_df] DEFAULT 0,
    [salesOverride] NVARCHAR(max),
    [salesEditedAt] DATETIME2,
    [salesEditedById] NVARCHAR(max),
    [rateBreakup] NVARCHAR(max),
    [purchaseAmount] DECIMAL(12,2),
    [vendorWeight] DECIMAL(10,3),
    [vendorCharges] NVARCHAR(max),
    [vendorCost] DECIMAL(12,2),
    [vendorCostSource] NVARCHAR(max),
    [vendorCostAt] DATETIME2,
    [forwardingNo] NVARCHAR(1000),
    [carrierStatus] NVARCHAR(max),
    [labelFormat] NVARCHAR(max),
    [labelData] NVARCHAR(max),
    [inScannedAt] DATETIME2,
    [inScanWeight] DECIMAL(10,3),
    [deliveredAt] DATETIME2,
    [receiverName] NVARCHAR(max),
    [podPath] NVARCHAR(max),
    [pickupRequestId] NVARCHAR(1000),
    [bagId] NVARCHAR(1000),
    [invoiceId] NVARCHAR(1000),
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Shipment_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    [clonedFromId] NVARCHAR(max),
    [cloneReason] NVARCHAR(max),
    CONSTRAINT [Shipment_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Shipment_awbNo_key] UNIQUE NONCLUSTERED ([awbNo])
);

-- CreateTable
CREATE TABLE [dbo].[ShipmentBox] (
    [id] NVARCHAR(1000) NOT NULL,
    [shipmentId] NVARCHAR(1000) NOT NULL,
    [length] DECIMAL(8,2) NOT NULL,
    [breadth] DECIMAL(8,2) NOT NULL,
    [height] DECIMAL(8,2) NOT NULL,
    [weight] DECIMAL(10,3) NOT NULL,
    [count] INT NOT NULL CONSTRAINT [ShipmentBox_count_df] DEFAULT 1,
    CONSTRAINT [ShipmentBox_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[ShipmentItem] (
    [id] NVARCHAR(1000) NOT NULL,
    [shipmentId] NVARCHAR(1000) NOT NULL,
    [description] NVARCHAR(max) NOT NULL,
    [hsCode] NVARCHAR(max),
    [quantity] INT NOT NULL CONSTRAINT [ShipmentItem_quantity_df] DEFAULT 1,
    [unit] NVARCHAR(max) NOT NULL CONSTRAINT [ShipmentItem_unit_df] DEFAULT 'PCS',
    [unitValue] DECIMAL(12,2) NOT NULL CONSTRAINT [ShipmentItem_unitValue_df] DEFAULT 0,
    [weight] DECIMAL(10,3),
    [countryOfOrigin] NVARCHAR(max) CONSTRAINT [ShipmentItem_countryOfOrigin_df] DEFAULT 'IN',
    [igstRate] DECIMAL(5,2),
    [igstAmount] DECIMAL(12,2),
    [boxNo] INT,
    [commodityCode] NVARCHAR(max),
    [gstRate] DECIMAL(5,2),
    CONSTRAINT [ShipmentItem_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[ShipmentPart] (
    [id] NVARCHAR(1000) NOT NULL,
    [shipmentId] NVARCHAR(1000) NOT NULL,
    [partNo] INT NOT NULL,
    [pcNo] NVARCHAR(1000) NOT NULL,
    [pieces] INT NOT NULL,
    [weight] DECIMAL(10,3) NOT NULL,
    [forwardingNo] NVARCHAR(max),
    [remarks] NVARCHAR(max),
    [bagId] NVARCHAR(1000),
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ShipmentPart_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [ShipmentPart_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [ShipmentPart_pcNo_key] UNIQUE NONCLUSTERED ([pcNo]),
    CONSTRAINT [ShipmentPart_shipmentId_partNo_key] UNIQUE NONCLUSTERED ([shipmentId],[partNo])
);

-- CreateTable
CREATE TABLE [dbo].[TrackingEvent] (
    [id] NVARCHAR(1000) NOT NULL,
    [shipmentId] NVARCHAR(1000) NOT NULL,
    [code] NVARCHAR(max) NOT NULL,
    [description] NVARCHAR(max) NOT NULL,
    [location] NVARCHAR(max),
    [eventAt] DATETIME2 NOT NULL,
    [source] NVARCHAR(1000) NOT NULL,
    [externalKey] NVARCHAR(1000),
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [TrackingEvent_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [TrackingEvent_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[CarrierLog] (
    [id] NVARCHAR(1000) NOT NULL,
    [shipmentId] NVARCHAR(1000),
    [carrier] NVARCHAR(max) NOT NULL,
    [operation] NVARCHAR(max) NOT NULL,
    [success] BIT NOT NULL,
    [durationMs] INT,
    [request] NVARCHAR(max),
    [response] NVARCHAR(max),
    [error] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [CarrierLog_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [CarrierLog_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[ShipmentAttachment] (
    [id] NVARCHAR(1000) NOT NULL,
    [shipmentId] NVARCHAR(1000) NOT NULL,
    [kind] NVARCHAR(max) NOT NULL,
    [name] NVARCHAR(max) NOT NULL,
    [path] NVARCHAR(max) NOT NULL,
    [size] INT NOT NULL,
    [visibleToCustomer] BIT NOT NULL CONSTRAINT [ShipmentAttachment_visibleToCustomer_df] DEFAULT 0,
    [uploadedById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ShipmentAttachment_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [ShipmentAttachment_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[ShipmentComment] (
    [id] NVARCHAR(1000) NOT NULL,
    [shipmentId] NVARCHAR(1000) NOT NULL,
    [text] NVARCHAR(max) NOT NULL,
    [internal] BIT NOT NULL CONSTRAINT [ShipmentComment_internal_df] DEFAULT 1,
    [userId] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ShipmentComment_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [ShipmentComment_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[AuditLog] (
    [id] NVARCHAR(1000) NOT NULL,
    [userId] NVARCHAR(max),
    [entity] NVARCHAR(1000) NOT NULL,
    [entityId] NVARCHAR(1000) NOT NULL,
    [action] NVARCHAR(max) NOT NULL,
    [data] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [AuditLog_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [AuditLog_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[SavedReport] (
    [id] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(1000) NOT NULL,
    [columns] NVARCHAR(max) NOT NULL,
    [filters] NVARCHAR(max) NOT NULL CONSTRAINT [SavedReport_filters_df] DEFAULT '{}',
    [roles] NVARCHAR(max) NOT NULL CONSTRAINT [SavedReport_roles_df] DEFAULT '[]',
    [portal] BIT NOT NULL CONSTRAINT [SavedReport_portal_df] DEFAULT 0,
    [active] BIT NOT NULL CONSTRAINT [SavedReport_active_df] DEFAULT 1,
    [settings] NVARCHAR(max) NOT NULL CONSTRAINT [SavedReport_settings_df] DEFAULT '{}',
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [SavedReport_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [SavedReport_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [SavedReport_name_key] UNIQUE NONCLUSTERED ([name])
);

-- CreateTable
CREATE TABLE [dbo].[WalletTxn] (
    [id] NVARCHAR(1000) NOT NULL,
    [txnNo] NVARCHAR(1000) NOT NULL,
    [customerId] NVARCHAR(1000) NOT NULL,
    [type] NVARCHAR(1000) NOT NULL,
    [amount] DECIMAL(12,2) NOT NULL,
    [balanceAfter] DECIMAL(12,2) NOT NULL,
    [shipmentId] NVARCHAR(1000),
    [awbNo] NVARCHAR(max),
    [receiptId] NVARCHAR(1000),
    [remarks] NVARCHAR(max),
    [lowAlert] BIT NOT NULL CONSTRAINT [WalletTxn_lowAlert_df] DEFAULT 0,
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [WalletTxn_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [WalletTxn_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [WalletTxn_txnNo_key] UNIQUE NONCLUSTERED ([txnNo])
);

-- CreateTable
CREATE TABLE [dbo].[OnlinePayment] (
    [id] NVARCHAR(1000) NOT NULL,
    [customerId] NVARCHAR(1000) NOT NULL,
    [gateway] NVARCHAR(max) NOT NULL,
    [orderId] NVARCHAR(1000) NOT NULL,
    [paymentId] NVARCHAR(1000),
    [amount] DECIMAL(12,2) NOT NULL,
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [OnlinePayment_status_df] DEFAULT 'CREATED',
    [error] NVARCHAR(max),
    [receiptId] NVARCHAR(max),
    [walletTxnId] NVARCHAR(max),
    [createdById] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [OnlinePayment_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [paidAt] DATETIME2,
    CONSTRAINT [OnlinePayment_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [OnlinePayment_orderId_key] UNIQUE NONCLUSTERED ([orderId])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Receipt_customerId_receiptDate_idx] ON [dbo].[Receipt]([customerId], [receiptDate]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CustomerNote_customerId_noteDate_idx] ON [dbo].[CustomerNote]([customerId], [noteDate]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PurchaseBill_vendorId_billDate_idx] ON [dbo].[PurchaseBill]([vendorId], [billDate]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PurchaseBillLine_shipmentId_idx] ON [dbo].[PurchaseBillLine]([shipmentId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VendorPayment_vendorId_paymentDate_idx] ON [dbo].[VendorPayment]([vendorId], [paymentDate]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OpeningBalance_customerId_idx] ON [dbo].[OpeningBalance]([customerId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OpeningBalance_vendorId_idx] ON [dbo].[OpeningBalance]([vendorId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CustomerRefund_customerId_refundDate_idx] ON [dbo].[CustomerRefund]([customerId], [refundDate]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VendorNote_vendorId_noteDate_idx] ON [dbo].[VendorNote]([vendorId], [noteDate]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [TallyExport_companyId_createdAt_idx] ON [dbo].[TallyExport]([companyId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Ticket_status_assignedToId_idx] ON [dbo].[Ticket]([status], [assignedToId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Ticket_customerId_idx] ON [dbo].[Ticket]([customerId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Ticket_shipmentId_idx] ON [dbo].[Ticket]([shipmentId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [TicketComment_ticketId_createdAt_idx] ON [dbo].[TicketComment]([ticketId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Inquiry_status_assignedToId_idx] ON [dbo].[Inquiry]([status], [assignedToId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [FollowUp_assignedToId_doneAt_dueAt_idx] ON [dbo].[FollowUp]([assignedToId], [doneAt], [dueAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Task_assignedToId_status_idx] ON [dbo].[Task]([assignedToId], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CustomsEntry_status_idx] ON [dbo].[CustomsEntry]([status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CustomsEntry_batchId_idx] ON [dbo].[CustomsEntry]([batchId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [FieldCash_userId_createdAt_idx] ON [dbo].[FieldCash]([userId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [FieldCash_handoverId_idx] ON [dbo].[FieldCash]([handoverId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CashHandover_userId_createdAt_idx] ON [dbo].[CashHandover]([userId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CashHandover_status_idx] ON [dbo].[CashHandover]([status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ManifestCharge_manifestId_idx] ON [dbo].[ManifestCharge]([manifestId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CustomerManifest_customerId_manifestDate_idx] ON [dbo].[CustomerManifest]([customerId], [manifestDate]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ZoneCountry_countryCode_idx] ON [dbo].[ZoneCountry]([countryCode]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [FuelSurcharge_vendorId_effectiveFrom_idx] ON [dbo].[FuelSurcharge]([vendorId], [effectiveFrom]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [FscRule_side_effectiveFrom_idx] ON [dbo].[FscRule]([side], [effectiveFrom]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [AddressBook_customerId_kind_name_idx] ON [dbo].[AddressBook]([customerId], [kind], [name]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [MasterRecord_type_name_idx] ON [dbo].[MasterRecord]([type], [name]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [MasterTrackingEvent_masterNo_idx] ON [dbo].[MasterTrackingEvent]([masterNo]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Notification_status_nextAttemptAt_idx] ON [dbo].[Notification]([status], [nextAttemptAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Notification_shipmentId_idx] ON [dbo].[Notification]([shipmentId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Notification_customerId_createdAt_idx] ON [dbo].[Notification]([customerId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PickupRequest_hubId_pickupDate_idx] ON [dbo].[PickupRequest]([hubId], [pickupDate]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PickupRequest_status_idx] ON [dbo].[PickupRequest]([status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RateContract_kind_serviceId_destZoneId_idx] ON [dbo].[RateContract]([kind], [serviceId], [destZoneId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [WeightRule_customerId_idx] ON [dbo].[WeightRule]([customerId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [WeightRule_serviceId_idx] ON [dbo].[WeightRule]([serviceId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [SpotRateRequest_customerId_createdAt_idx] ON [dbo].[SpotRateRequest]([customerId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [SpotRateRequest_status_idx] ON [dbo].[SpotRateRequest]([status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VendorComparison_kind_createdAt_idx] ON [dbo].[VendorComparison]([kind], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Shipment_customerId_bookingDate_idx] ON [dbo].[Shipment]([customerId], [bookingDate]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Shipment_status_idx] ON [dbo].[Shipment]([status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Shipment_onHold_idx] ON [dbo].[Shipment]([onHold]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Shipment_forwardingNo_idx] ON [dbo].[Shipment]([forwardingNo]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Shipment_invoiceId_idx] ON [dbo].[Shipment]([invoiceId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ShipmentPart_bagId_idx] ON [dbo].[ShipmentPart]([bagId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [TrackingEvent_shipmentId_eventAt_idx] ON [dbo].[TrackingEvent]([shipmentId], [eventAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CarrierLog_shipmentId_idx] ON [dbo].[CarrierLog]([shipmentId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ShipmentAttachment_shipmentId_idx] ON [dbo].[ShipmentAttachment]([shipmentId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ShipmentComment_shipmentId_createdAt_idx] ON [dbo].[ShipmentComment]([shipmentId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [AuditLog_entity_entityId_idx] ON [dbo].[AuditLog]([entity], [entityId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [WalletTxn_customerId_createdAt_idx] ON [dbo].[WalletTxn]([customerId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [WalletTxn_shipmentId_idx] ON [dbo].[WalletTxn]([shipmentId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [WalletTxn_receiptId_idx] ON [dbo].[WalletTxn]([receiptId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OnlinePayment_customerId_createdAt_idx] ON [dbo].[OnlinePayment]([customerId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [OnlinePayment_status_idx] ON [dbo].[OnlinePayment]([status]);

-- Unique values that may be NULL (filtered: many NULLs allowed, like PostgreSQL)
CREATE UNIQUE NONCLUSTERED INDEX [EInvoice_invoiceId_key] ON [dbo].[EInvoice]([invoiceId]) WHERE [invoiceId] IS NOT NULL;
CREATE UNIQUE NONCLUSTERED INDEX [EInvoice_noteId_key] ON [dbo].[EInvoice]([noteId]) WHERE [noteId] IS NOT NULL;
CREATE UNIQUE NONCLUSTERED INDEX [EInvoice_irn_key] ON [dbo].[EInvoice]([irn]) WHERE [irn] IS NOT NULL;
CREATE UNIQUE NONCLUSTERED INDEX [MasterRecord_type_code_key] ON [dbo].[MasterRecord]([type],[code]) WHERE [code] IS NOT NULL;
CREATE UNIQUE NONCLUSTERED INDEX [SpotRateRequest_shipmentId_key] ON [dbo].[SpotRateRequest]([shipmentId]) WHERE [shipmentId] IS NOT NULL;
CREATE UNIQUE NONCLUSTERED INDEX [TrackingEvent_shipmentId_externalKey_key] ON [dbo].[TrackingEvent]([shipmentId],[externalKey]) WHERE [externalKey] IS NOT NULL;
CREATE UNIQUE NONCLUSTERED INDEX [OnlinePayment_paymentId_key] ON [dbo].[OnlinePayment]([paymentId]) WHERE [paymentId] IS NOT NULL;

-- AddForeignKey
ALTER TABLE [dbo].[Receipt] ADD CONSTRAINT [Receipt_companyId_fkey] FOREIGN KEY ([companyId]) REFERENCES [dbo].[Company]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Receipt] ADD CONSTRAINT [Receipt_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Customer]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ReceiptAllocation] ADD CONSTRAINT [ReceiptAllocation_receiptId_fkey] FOREIGN KEY ([receiptId]) REFERENCES [dbo].[Receipt]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ReceiptAllocation] ADD CONSTRAINT [ReceiptAllocation_invoiceId_fkey] FOREIGN KEY ([invoiceId]) REFERENCES [dbo].[Invoice]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[CustomerNote] ADD CONSTRAINT [CustomerNote_companyId_fkey] FOREIGN KEY ([companyId]) REFERENCES [dbo].[Company]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[CustomerNote] ADD CONSTRAINT [CustomerNote_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Customer]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[CustomerNote] ADD CONSTRAINT [CustomerNote_invoiceId_fkey] FOREIGN KEY ([invoiceId]) REFERENCES [dbo].[Invoice]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PurchaseBill] ADD CONSTRAINT [PurchaseBill_vendorId_fkey] FOREIGN KEY ([vendorId]) REFERENCES [dbo].[Vendor]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PurchaseBill] ADD CONSTRAINT [PurchaseBill_companyId_fkey] FOREIGN KEY ([companyId]) REFERENCES [dbo].[Company]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PurchaseBillLine] ADD CONSTRAINT [PurchaseBillLine_billId_fkey] FOREIGN KEY ([billId]) REFERENCES [dbo].[PurchaseBill]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PurchaseBillLine] ADD CONSTRAINT [PurchaseBillLine_shipmentId_fkey] FOREIGN KEY ([shipmentId]) REFERENCES [dbo].[Shipment]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[VendorPayment] ADD CONSTRAINT [VendorPayment_vendorId_fkey] FOREIGN KEY ([vendorId]) REFERENCES [dbo].[Vendor]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[VendorPayment] ADD CONSTRAINT [VendorPayment_companyId_fkey] FOREIGN KEY ([companyId]) REFERENCES [dbo].[Company]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Ticket] ADD CONSTRAINT [Ticket_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Customer]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Ticket] ADD CONSTRAINT [Ticket_shipmentId_fkey] FOREIGN KEY ([shipmentId]) REFERENCES [dbo].[Shipment]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Ticket] ADD CONSTRAINT [Ticket_assignedToId_fkey] FOREIGN KEY ([assignedToId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[TicketComment] ADD CONSTRAINT [TicketComment_ticketId_fkey] FOREIGN KEY ([ticketId]) REFERENCES [dbo].[Ticket]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Inquiry] ADD CONSTRAINT [Inquiry_assignedToId_fkey] FOREIGN KEY ([assignedToId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Inquiry] ADD CONSTRAINT [Inquiry_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Customer]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[FollowUp] ADD CONSTRAINT [FollowUp_inquiryId_fkey] FOREIGN KEY ([inquiryId]) REFERENCES [dbo].[Inquiry]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[FollowUp] ADD CONSTRAINT [FollowUp_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Customer]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[FollowUp] ADD CONSTRAINT [FollowUp_ticketId_fkey] FOREIGN KEY ([ticketId]) REFERENCES [dbo].[Ticket]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[FollowUp] ADD CONSTRAINT [FollowUp_assignedToId_fkey] FOREIGN KEY ([assignedToId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Task] ADD CONSTRAINT [Task_assignedToId_fkey] FOREIGN KEY ([assignedToId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[CustomsEntry] ADD CONSTRAINT [CustomsEntry_shipmentId_fkey] FOREIGN KEY ([shipmentId]) REFERENCES [dbo].[Shipment]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[CustomsEntry] ADD CONSTRAINT [CustomsEntry_batchId_fkey] FOREIGN KEY ([batchId]) REFERENCES [dbo].[CustomsBatch]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[FieldCash] ADD CONSTRAINT [FieldCash_handoverId_fkey] FOREIGN KEY ([handoverId]) REFERENCES [dbo].[CashHandover]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[InvoiceSeries] ADD CONSTRAINT [InvoiceSeries_companyId_fkey] FOREIGN KEY ([companyId]) REFERENCES [dbo].[Company]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Invoice] ADD CONSTRAINT [Invoice_companyId_fkey] FOREIGN KEY ([companyId]) REFERENCES [dbo].[Company]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Invoice] ADD CONSTRAINT [Invoice_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Customer]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[EInvoice] ADD CONSTRAINT [EInvoice_invoiceId_fkey] FOREIGN KEY ([invoiceId]) REFERENCES [dbo].[Invoice]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[EInvoice] ADD CONSTRAINT [EInvoice_noteId_fkey] FOREIGN KEY ([noteId]) REFERENCES [dbo].[CustomerNote]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Bag] ADD CONSTRAINT [Bag_hubId_fkey] FOREIGN KEY ([hubId]) REFERENCES [dbo].[Hub]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Bag] ADD CONSTRAINT [Bag_manifestId_fkey] FOREIGN KEY ([manifestId]) REFERENCES [dbo].[Manifest]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Manifest] ADD CONSTRAINT [Manifest_hubId_fkey] FOREIGN KEY ([hubId]) REFERENCES [dbo].[Hub]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Manifest] ADD CONSTRAINT [Manifest_vendorId_fkey] FOREIGN KEY ([vendorId]) REFERENCES [dbo].[Vendor]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ManifestCharge] ADD CONSTRAINT [ManifestCharge_manifestId_fkey] FOREIGN KEY ([manifestId]) REFERENCES [dbo].[Manifest]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[CustomerManifest] ADD CONSTRAINT [CustomerManifest_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Customer]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[CustomerManifest] ADD CONSTRAINT [CustomerManifest_hubId_fkey] FOREIGN KEY ([hubId]) REFERENCES [dbo].[Hub]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[CustomerManifestItem] ADD CONSTRAINT [CustomerManifestItem_manifestId_fkey] FOREIGN KEY ([manifestId]) REFERENCES [dbo].[CustomerManifest]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[CustomerManifestItem] ADD CONSTRAINT [CustomerManifestItem_shipmentId_fkey] FOREIGN KEY ([shipmentId]) REFERENCES [dbo].[Shipment]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Customer] ADD CONSTRAINT [Customer_billingCompanyId_fkey] FOREIGN KEY ([billingCompanyId]) REFERENCES [dbo].[Company]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Service] ADD CONSTRAINT [Service_vendorId_fkey] FOREIGN KEY ([vendorId]) REFERENCES [dbo].[Vendor]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ZoneCountry] ADD CONSTRAINT [ZoneCountry_zoneId_fkey] FOREIGN KEY ([zoneId]) REFERENCES [dbo].[Zone]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[FuelSurcharge] ADD CONSTRAINT [FuelSurcharge_vendorId_fkey] FOREIGN KEY ([vendorId]) REFERENCES [dbo].[Vendor]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PickupRequest] ADD CONSTRAINT [PickupRequest_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Customer]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PickupRequest] ADD CONSTRAINT [PickupRequest_hubId_fkey] FOREIGN KEY ([hubId]) REFERENCES [dbo].[Hub]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PickupRequest] ADD CONSTRAINT [PickupRequest_pickupSheetId_fkey] FOREIGN KEY ([pickupSheetId]) REFERENCES [dbo].[PickupSheet]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PickupSheet] ADD CONSTRAINT [PickupSheet_hubId_fkey] FOREIGN KEY ([hubId]) REFERENCES [dbo].[Hub]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PickupSheet] ADD CONSTRAINT [PickupSheet_assignedToId_fkey] FOREIGN KEY ([assignedToId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Drs] ADD CONSTRAINT [Drs_hubId_fkey] FOREIGN KEY ([hubId]) REFERENCES [dbo].[Hub]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Drs] ADD CONSTRAINT [Drs_deliveryBoyId_fkey] FOREIGN KEY ([deliveryBoyId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[DrsItem] ADD CONSTRAINT [DrsItem_drsId_fkey] FOREIGN KEY ([drsId]) REFERENCES [dbo].[Drs]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[DrsItem] ADD CONSTRAINT [DrsItem_shipmentId_fkey] FOREIGN KEY ([shipmentId]) REFERENCES [dbo].[Shipment]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[TransferManifest] ADD CONSTRAINT [TransferManifest_fromHubId_fkey] FOREIGN KEY ([fromHubId]) REFERENCES [dbo].[Hub]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[TransferManifest] ADD CONSTRAINT [TransferManifest_toHubId_fkey] FOREIGN KEY ([toHubId]) REFERENCES [dbo].[Hub]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[TransferItem] ADD CONSTRAINT [TransferItem_transferId_fkey] FOREIGN KEY ([transferId]) REFERENCES [dbo].[TransferManifest]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[TransferItem] ADD CONSTRAINT [TransferItem_shipmentId_fkey] FOREIGN KEY ([shipmentId]) REFERENCES [dbo].[Shipment]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[User] ADD CONSTRAINT [User_roleId_fkey] FOREIGN KEY ([roleId]) REFERENCES [dbo].[Role]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[User] ADD CONSTRAINT [User_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Customer]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[UserHub] ADD CONSTRAINT [UserHub_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[UserHub] ADD CONSTRAINT [UserHub_hubId_fkey] FOREIGN KEY ([hubId]) REFERENCES [dbo].[Hub]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[RateContract] ADD CONSTRAINT [RateContract_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Customer]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[RateContract] ADD CONSTRAINT [RateContract_vendorId_fkey] FOREIGN KEY ([vendorId]) REFERENCES [dbo].[Vendor]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[RateContract] ADD CONSTRAINT [RateContract_serviceId_fkey] FOREIGN KEY ([serviceId]) REFERENCES [dbo].[Service]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[RateContract] ADD CONSTRAINT [RateContract_destZoneId_fkey] FOREIGN KEY ([destZoneId]) REFERENCES [dbo].[Zone]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[RateSlab] ADD CONSTRAINT [RateSlab_contractId_fkey] FOREIGN KEY ([contractId]) REFERENCES [dbo].[RateContract]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[WeightRule] ADD CONSTRAINT [WeightRule_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Customer]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[WeightRule] ADD CONSTRAINT [WeightRule_serviceId_fkey] FOREIGN KEY ([serviceId]) REFERENCES [dbo].[Service]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ContractCharge] ADD CONSTRAINT [ContractCharge_contractId_fkey] FOREIGN KEY ([contractId]) REFERENCES [dbo].[RateContract]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Shipment] ADD CONSTRAINT [Shipment_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Customer]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Shipment] ADD CONSTRAINT [Shipment_serviceId_fkey] FOREIGN KEY ([serviceId]) REFERENCES [dbo].[Service]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Shipment] ADD CONSTRAINT [Shipment_hubId_fkey] FOREIGN KEY ([hubId]) REFERENCES [dbo].[Hub]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Shipment] ADD CONSTRAINT [Shipment_pickupRequestId_fkey] FOREIGN KEY ([pickupRequestId]) REFERENCES [dbo].[PickupRequest]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Shipment] ADD CONSTRAINT [Shipment_bagId_fkey] FOREIGN KEY ([bagId]) REFERENCES [dbo].[Bag]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Shipment] ADD CONSTRAINT [Shipment_invoiceId_fkey] FOREIGN KEY ([invoiceId]) REFERENCES [dbo].[Invoice]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ShipmentBox] ADD CONSTRAINT [ShipmentBox_shipmentId_fkey] FOREIGN KEY ([shipmentId]) REFERENCES [dbo].[Shipment]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ShipmentItem] ADD CONSTRAINT [ShipmentItem_shipmentId_fkey] FOREIGN KEY ([shipmentId]) REFERENCES [dbo].[Shipment]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ShipmentPart] ADD CONSTRAINT [ShipmentPart_shipmentId_fkey] FOREIGN KEY ([shipmentId]) REFERENCES [dbo].[Shipment]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ShipmentPart] ADD CONSTRAINT [ShipmentPart_bagId_fkey] FOREIGN KEY ([bagId]) REFERENCES [dbo].[Bag]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[TrackingEvent] ADD CONSTRAINT [TrackingEvent_shipmentId_fkey] FOREIGN KEY ([shipmentId]) REFERENCES [dbo].[Shipment]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[CarrierLog] ADD CONSTRAINT [CarrierLog_shipmentId_fkey] FOREIGN KEY ([shipmentId]) REFERENCES [dbo].[Shipment]([id]) ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ShipmentAttachment] ADD CONSTRAINT [ShipmentAttachment_shipmentId_fkey] FOREIGN KEY ([shipmentId]) REFERENCES [dbo].[Shipment]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ShipmentComment] ADD CONSTRAINT [ShipmentComment_shipmentId_fkey] FOREIGN KEY ([shipmentId]) REFERENCES [dbo].[Shipment]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[WalletTxn] ADD CONSTRAINT [WalletTxn_customerId_fkey] FOREIGN KEY ([customerId]) REFERENCES [dbo].[Customer]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH

