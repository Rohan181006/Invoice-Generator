import { Schema, model, models, type Model, type Types } from "mongoose";
import { applyTenantPlugin } from "@/lib/tenancy/plugin";
import { addressSchema, type IAddress } from "./tenant.model";

export const INVOICE_STATUSES = ["DRAFT", "FINAL", "CANCELLED"] as const;
export const PAYMENT_STATUSES = ["UNPAID", "PARTIAL", "PAID"] as const;
export const GST_TYPES = ["INTRA_STATE", "INTER_STATE"] as const;
export const PAYMENT_MODES = ["CASH", "UPI", "NEFT", "RTGS", "CHEQUE", "OTHER"] as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type GstType = (typeof GST_TYPES)[number];
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export interface IShipmentRow {
  _id: Types.ObjectId;
  beSbNo: string;
  beSbDate: string;
  description: string;
  duty: number;
  assessableValue: number;
  packages: number;
  weight: number;
  hawbNo: string;
  hawbDate: string;
  mawbNo: string;
  mawbDate: string;
}

export interface IInvoiceParticular {
  _id: Types.ObjectId;
  serialNo: number;
  description: string;
  sacCode: string;
  nonTaxableAmount: number;
  taxableAmount: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
}

export interface IInvoiceTotals {
  totalNonTaxable: number;
  totalTaxable: number;
  totalCGST: number;
  totalSGST: number;
  totalIGST: number;
  grandTotal: number;
  advancePaid: number;
  balanceDue: number;
  amountInWords: string;
}

export interface IInvoicePayment {
  _id: Types.ObjectId;
  requestId?: string;
  auditPending?: boolean;
  recordedAt?: Date;
  amount: number;
  paidAt: Date;
  mode: PaymentMode;
  reference: string;
  note: string;
  recordedBy: Types.ObjectId;
}

export interface IIssuerSnapshot {
  name: string;
  address: IAddress;
  email: string;
  phone: string;
  gstin: string;
  pan: string;
  jurisdiction: string;
  highCourtCity?: string;
  logoFileId: string;
  signatureFileId: string;
}

export interface IRecipientSnapshot {
  name: string;
  address: IAddress;
  addressText?: string;
  gstin: string;
  email: string;
  phone: string;
}

export interface IBankSnapshot {
  accountNumber: string;
  bankName: string;
  branch: string;
  ifsc: string;
}

export interface IInvoice {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  recipientId: Types.ObjectId;
  status: InvoiceStatus;
  paymentStatus: PaymentStatus;
  revision?: number;
  invoiceNumber?: string;
  invoiceDate: Date;
  placeOfSupplyStateCode: string;
  gstType: GstType;
  gstTypeOverridden: boolean;
  shipper: string;
  issuerBillNumber: string;
  recipientName: string;
  recipientGstin: string;
  recipientAddressOverride?: string;
  shipmentRows: IShipmentRow[];
  particulars: IInvoiceParticular[];
  totals: IInvoiceTotals;
  gmrWarehouseCharges?: number;
  issuerSnapshot?: IIssuerSnapshot;
  recipientSnapshot?: IRecipientSnapshot;
  bankSnapshot?: IBankSnapshot;
  snapshotVersion?: number;
  termsSnapshot?: string;
  accentColorSnapshot?: string;
  payments: IInvoicePayment[];
  signatureEnabled: boolean;
  terms: string;
  notes: string;
  finalizedAt?: Date;
  finalizedBy?: Types.ObjectId;
  finalizationReviewKey?: string;
  finalizationAuditPending?: boolean;
  paymentMigrationState?: "PENDING" | "MIGRATED" | "EXCEPTION";
  paymentMigrationError?: string;
  cancelledAt?: Date;
  cancellationReason: string;
  createdBy: Types.ObjectId;
  isDeleted: boolean;
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const shipmentRowSchema = new Schema<IShipmentRow>(
  {
    beSbNo: { type: String, default: "", trim: true },
    beSbDate: { type: String, default: "", trim: true },
    description: { type: String, default: "", trim: true },
    duty: { type: Number, default: 0, min: 0 },
    assessableValue: { type: Number, default: 0, min: 0 },
    packages: { type: Number, default: 0, min: 0 },
    weight: { type: Number, default: 0, min: 0 },
    hawbNo: { type: String, default: "", trim: true },
    hawbDate: { type: String, default: "", trim: true },
    mawbNo: { type: String, default: "", trim: true },
    mawbDate: { type: String, default: "", trim: true },
  },
  { _id: true },
);

const particularSchema = new Schema<IInvoiceParticular>(
  {
    serialNo: { type: Number, required: true, min: 0 },
    description: { type: String, required: true, trim: true },
    sacCode: { type: String, default: "", trim: true },
    nonTaxableAmount: { type: Number, default: 0, min: 0 },
    taxableAmount: { type: Number, default: 0, min: 0 },
    cgstRate: { type: Number, default: 0, min: 0, max: 10000 },
    sgstRate: { type: Number, default: 0, min: 0, max: 10000 },
    igstRate: { type: Number, default: 0, min: 0, max: 10000 },
    cgstAmount: { type: Number, default: 0, min: 0 },
    sgstAmount: { type: Number, default: 0, min: 0 },
    igstAmount: { type: Number, default: 0, min: 0 },
  },
  { _id: true },
);

const totalsSchema = new Schema<IInvoiceTotals>(
  {
    totalNonTaxable: { type: Number, default: 0 },
    totalTaxable: { type: Number, default: 0 },
    totalCGST: { type: Number, default: 0 },
    totalSGST: { type: Number, default: 0 },
    totalIGST: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
    advancePaid: { type: Number, default: 0 },
    balanceDue: { type: Number, default: 0 },
    amountInWords: { type: String, default: "" },
  },
  { _id: false },
);

const paymentSchema = new Schema<IInvoicePayment>(
  {
    requestId: { type: String },
    auditPending: { type: Boolean },
    recordedAt: { type: Date },
    amount: { type: Number, required: true, min: 0 },
    paidAt: { type: Date, required: true, default: () => new Date() },
    mode: { type: String, enum: PAYMENT_MODES, required: true, default: "OTHER" },
    reference: { type: String, default: "", trim: true },
    note: { type: String, default: "", trim: true },
    recordedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { _id: true },
);

const issuerSnapshotSchema = new Schema<IIssuerSnapshot>(
  {
    name: { type: String, required: true },
    address: { type: addressSchema, required: true },
    email: { type: String, default: "" },
    phone: { type: String, default: "" },
    gstin: { type: String, default: "" },
    pan: { type: String, default: "" },
    jurisdiction: { type: String, default: "" },
    highCourtCity: { type: String, default: "" },
    logoFileId: { type: String, default: "" },
    signatureFileId: { type: String, default: "" },
  },
  { _id: false },
);

const recipientSnapshotSchema = new Schema<IRecipientSnapshot>(
  {
    name: { type: String, required: true },
    address: { type: addressSchema, required: true },
    addressText: { type: String },
    gstin: { type: String, default: "" },
    email: { type: String, default: "" },
    phone: { type: String, default: "" },
  },
  { _id: false },
);

const bankSnapshotSchema = new Schema<IBankSnapshot>(
  {
    accountNumber: { type: String, required: true },
    bankName: { type: String, required: true },
    branch: { type: String, required: true },
    ifsc: { type: String, required: true },
  },
  { _id: false },
);

const invoiceSchema = new Schema<IInvoice>(
  {
    recipientId: { type: Schema.Types.ObjectId, ref: "Recipient", required: true },
    status: { type: String, enum: INVOICE_STATUSES, required: true, default: "DRAFT" },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, required: true, default: "UNPAID" },
    revision: { type: Number, min: 0, default: 0 },
    invoiceNumber: { type: String },
    invoiceDate: { type: Date, required: true, default: () => new Date() },
    placeOfSupplyStateCode: { type: String, required: true, trim: true },
    gstType: { type: String, enum: GST_TYPES, required: true, default: "INTRA_STATE" },
    gstTypeOverridden: { type: Boolean, default: false },
    shipper: { type: String, default: "", trim: true },
    issuerBillNumber: { type: String, default: "", trim: true },
    recipientName: { type: String, required: true, trim: true },
    recipientGstin: { type: String, default: "", trim: true, uppercase: true },
    recipientAddressOverride: { type: String, trim: true },
    shipmentRows: { type: [shipmentRowSchema], default: [] },
    particulars: { type: [particularSchema], default: [] },
    totals: { type: totalsSchema, required: true, default: () => ({}) },
    gmrWarehouseCharges: { type: Number, min: 0 },
    issuerSnapshot: { type: issuerSnapshotSchema },
    recipientSnapshot: { type: recipientSnapshotSchema },
    bankSnapshot: { type: bankSnapshotSchema },
    snapshotVersion: { type: Number },
    termsSnapshot: { type: String },
    accentColorSnapshot: { type: String },
    payments: { type: [paymentSchema], default: [] },
    signatureEnabled: { type: Boolean, default: true },
    terms: { type: String, default: "", trim: true },
    notes: { type: String, default: "", trim: true },
    finalizedAt: { type: Date },
    finalizedBy: { type: Schema.Types.ObjectId, ref: "User" },
    finalizationReviewKey: { type: String },
    finalizationAuditPending: { type: Boolean },
    paymentMigrationState: { type: String, enum: ["PENDING", "MIGRATED", "EXCEPTION"] },
    paymentMigrationError: { type: String, default: "" },
    cancelledAt: { type: Date },
    cancellationReason: { type: String, default: "", trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date },
  },
  { timestamps: true },
);

applyTenantPlugin(invoiceSchema);
invoiceSchema.index(
  { tenantId: 1, invoiceNumber: 1 },
  { unique: true, partialFilterExpression: { invoiceNumber: { $type: "string" } } },
);
invoiceSchema.index({ tenantId: 1, createdAt: -1 });
invoiceSchema.index({ tenantId: 1, recipientId: 1, createdAt: -1 });
invoiceSchema.index({
  tenantId: 1,
  recipientId: 1,
  status: 1,
  isDeleted: 1,
  invoiceDate: 1,
  invoiceNumber: 1,
  _id: 1,
});
invoiceSchema.index({ tenantId: 1, status: 1 });
invoiceSchema.index({ tenantId: 1, invoiceDate: -1 });
invoiceSchema.index({ tenantId: 1, status: 1, invoiceDate: -1 });
invoiceSchema.index({ tenantId: 1, isDeleted: 1, createdAt: -1 });
invoiceSchema.index({ tenantId: 1, isDeleted: 1, updatedAt: -1 });
invoiceSchema.index({ tenantId: 1, isDeleted: 1, invoiceNumber: 1 });
invoiceSchema.index({ tenantId: 1, isDeleted: 1, paymentStatus: 1, updatedAt: -1 });
invoiceSchema.index({ finalizationAuditPending: 1 }, { partialFilterExpression: { finalizationAuditPending: true } });
invoiceSchema.index({ "payments.auditPending": 1 }, { partialFilterExpression: { "payments.auditPending": true } });
invoiceSchema.index({ tenantId: 1, isDeleted: 1, recipientName: 1 });
invoiceSchema.index({ invoiceNumber: "text", recipientName: "text" });

// Refresh cached Mongoose model during dev HMR if new schema paths were added.
const existingInvoiceModel = models.Invoice as Model<IInvoice> | undefined;
const existingShipmentPath = existingInvoiceModel?.schema.path("shipmentRows") as
  | { schema?: Schema }
  | undefined;
if (
  existingInvoiceModel &&
  (!existingShipmentPath?.schema?.path("beSbDate") ||
    !existingInvoiceModel.schema.path("gmrWarehouseCharges") ||
    !existingInvoiceModel.schema.path("finalizationReviewKey"))
) {
  delete models.Invoice;
}

export const InvoiceModel =
  (models.Invoice as Model<IInvoice> | undefined) ?? model<IInvoice>("Invoice", invoiceSchema);
