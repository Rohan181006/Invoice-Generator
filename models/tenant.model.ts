import { Schema, model, models, type Model, type Types } from "mongoose";
import { DEFAULT_ACCENT_COLOR } from "@/lib/company/accent";
import { HEX_COLOR_REGEX } from "@/schemas/common";

export interface IAddress {
  line1: string;
  line2: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
}

export interface IBankAccount {
  accountNumber: string;
  bankName: string;
  branch: string;
  ifsc: string;
  isDefault: boolean;
}

export interface ICompanyProfile {
  name: string;
  // Collected during onboarding; new tenants start with only a company name.
  address?: IAddress;
  email: string;
  phone: string;
  logoFileId: string;
  signatureFileId: string;
  accentColor?: string;
  gstin: string;
  pan: string;
  jurisdiction: string;
  highCourtCity?: string;
  bankAccounts: IBankAccount[];
  invoicePrefix: string;
  financialYearStartMonth: number;
  defaultTerms: string;
  defaultNotes: string;
}

export interface ITenant {
  name: string;
  companyProfile: ICompanyProfile;
  onboardingCompleted: boolean;
  invoiceNumberSetupCompleted?: boolean;
  invoiceNumberSetupLastNumber?: number;
  invoiceNumberSetupFinancialYear?: string;
  activeDriveConnectionId?: Types.ObjectId;
  driveAuthorizedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const addressSchema = new Schema<IAddress>(
  {
    line1: { type: String, required: true, trim: true },
    line2: { type: String, default: "", trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    stateCode: { type: String, required: true, trim: true },
    pincode: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const bankAccountSchema = new Schema<IBankAccount>(
  {
    accountNumber: { type: String, required: true, trim: true },
    bankName: { type: String, required: true, trim: true },
    branch: { type: String, required: true, trim: true },
    ifsc: { type: String, required: true, trim: true, uppercase: true },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true },
);

const companyProfileSchema = new Schema<ICompanyProfile>(
  {
    name: { type: String, required: true, trim: true },
    address: { type: addressSchema, default: undefined },
    email: { type: String, default: "", trim: true, lowercase: true },
    phone: { type: String, default: "", trim: true },
    logoFileId: { type: String, default: "" },
    signatureFileId: { type: String, default: "" },
    accentColor: {
      type: String,
      default: DEFAULT_ACCENT_COLOR,
      trim: true,
      match: HEX_COLOR_REGEX,
    },
    gstin: { type: String, default: "", trim: true, uppercase: true },
    pan: { type: String, default: "", trim: true, uppercase: true },
    jurisdiction: { type: String, default: "", trim: true },
    highCourtCity: { type: String, default: "", trim: true },
    bankAccounts: { type: [bankAccountSchema], default: [] },
    invoicePrefix: { type: String, default: "INV", trim: true },
    financialYearStartMonth: { type: Number, default: 4, min: 1, max: 12 },
    defaultTerms: { type: String, default: "" },
    defaultNotes: { type: String, default: "" },
  },
  { _id: false },
);

const tenantSchema = new Schema<ITenant>(
  {
    name: { type: String, required: true, trim: true },
    companyProfile: { type: companyProfileSchema, required: true },
    onboardingCompleted: { type: Boolean, default: false },
    invoiceNumberSetupCompleted: { type: Boolean, default: false },
    invoiceNumberSetupLastNumber: { type: Number, default: 0, min: 0 },
    invoiceNumberSetupFinancialYear: { type: String, default: "" },
    activeDriveConnectionId: { type: Schema.Types.ObjectId, ref: "DriveConnection" },
    driveAuthorizedAt: { type: Date },
  },
  { timestamps: true },
);

const existingTenantModel = models.Tenant as Model<ITenant> | undefined;
if (
  existingTenantModel &&
  !existingTenantModel.schema.path("activeDriveConnectionId")
) {
  delete models.Tenant;
}

export const TenantModel =
  (models.Tenant as Model<ITenant> | undefined) ?? model<ITenant>("Tenant", tenantSchema);
