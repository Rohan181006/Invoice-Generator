import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db/mongoose";
import { scopedCreate } from "@/lib/tenancy/scope";
import { RecipientModel } from "@/models/recipient.model";
import { RecipientParticularModel } from "@/models/recipient-particular.model";
import { TenantModel } from "@/models/tenant.model";
import { UserModel } from "@/models/user.model";
import { signupSchema } from "@/schemas/auth";
import { companyProfileSchema } from "@/schemas/tenant";
import type { InvoiceFormValues } from "@/schemas/invoice";
import { createTenantWithOwner } from "@/services/tenant.service";
import { createDraft } from "@/services/invoice.service";
import { finalizeInvoice, recordPayment } from "@/services/invoice-lifecycle.service";

if (process.env.MONGODB_URI === undefined) {
  try {
    process.loadEnvFile(".env");
  } catch {
    void 0;
  }
}

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_PROD_SEED !== "1") {
    throw new Error("Refusing to run demo seed script in NODE_ENV=production (set ALLOW_PROD_SEED=1 to override).");
  }
  await connectToDatabase();

  const input = signupSchema.parse({
    name: process.env.SEED_OWNER_NAME ?? "Demo Owner",
    companyName: process.env.SEED_COMPANY_NAME ?? "Demo Traders",
    email: process.env.SEED_EMAIL ?? "owner@demo.in",
    password: process.env.SEED_PASSWORD ?? "Demo@12345",
  });

  const existing = await UserModel.findOne({ email: input.email }).select("_id").lean();
  if (existing) {
    console.log(`Demo user ${input.email} already exists; skipping seed.`);
    return;
  }

  const { tenant, owner } = await createTenantWithOwner(input);
  const ctx = {
    tenantId: tenant._id.toString(),
    userId: owner._id.toString(),
    role: "OWNER" as const,
  };

  const companyProfile = companyProfileSchema.parse({
    name: input.companyName,
    address: {
      line1: "101, Business Park",
      line2: "Andheri East",
      city: "Mumbai",
      state: "Maharashtra",
      stateCode: "27",
      pincode: "400069",
    },
    email: "billing@demotraders.in",
    phone: "02212345678",
    logoFileId: "",
    signatureFileId: "",
    gstin: "27AAPFU0939F1ZV",
    pan: "AAPFU0939F",
    jurisdiction: "Maharashtra",
    bankAccounts: [
      {
        accountNumber: "12345678901",
        bankName: "Demo Bank",
        branch: "Andheri East",
        ifsc: "HDFC0000123",
        isDefault: true,
      },
    ],
    invoicePrefix: "DEMO",
    financialYearStartMonth: 4,
    defaultTerms: "Payment due within 15 days of invoice date.",
    defaultNotes: "Thank you for your business.",
  });

  await TenantModel.updateOne(
    { _id: ctx.tenantId },
    { $set: { companyProfile, onboardingCompleted: true } },
  );

  const mumbai = await scopedCreate(RecipientModel, ctx, {
    name: "Sample Customer",
    address: {
      line1: "12, MG Road",
      line2: "",
      city: "Mumbai",
      state: "Maharashtra",
      stateCode: "27",
      pincode: "400001",
    },
    gstin: "27AAPFU0939F1ZV",
    email: "customer@example.in",
    phone: "9876543210",
  });

  const bengaluru = await scopedCreate(RecipientModel, ctx, {
    name: "South India Traders",
    address: {
      line1: "45, Main Street",
      line2: "",
      city: "Bengaluru",
      state: "Karnataka",
      stateCode: "29",
      pincode: "560001",
    },
    gstin: "29AAPFU0939F1ZV",
    email: "accounts@southindia.example.in",
    phone: "9888888888",
  });

  await scopedCreate(RecipientParticularModel, ctx, {
    recipientId: mumbai._id,
    description: "Professional services",
    sacCode: "998213",
    defaultTaxType: "TAXABLE",
    defaultAmount: 100000,
    defaultCgstRate: 900,
    defaultSgstRate: 900,
    defaultIgstRate: 1800,
    usageCount: 0,
  });

  await scopedCreate(RecipientParticularModel, ctx, {
    recipientId: bengaluru._id,
    description: "Freight and handling",
    sacCode: "996512",
    defaultTaxType: "TAXABLE",
    defaultAmount: 25000,
    defaultCgstRate: 900,
    defaultSgstRate: 900,
    defaultIgstRate: 1800,
    usageCount: 0,
  });

  const baseValues: InvoiceFormValues = {
    recipientId: mumbai._id.toString(),
    invoiceDate: new Date().toISOString().slice(0, 10),
    placeOfSupplyStateCode: "27",
    gstType: "INTRA_STATE",
    gstTypeOverridden: false,
    shipper: "Demo Traders",
    issuerBillNumber: "BT-1001",
    recipientName: mumbai.name,
    recipientGstin: mumbai.gstin ?? "",
    shipmentRows: [],
    particulars: [
      {
        description: "Professional services",
        sacCode: "998213",
        taxType: "TAXABLE",
        amountRupees: 1000,
        cgstPercent: 9,
        sgstPercent: 9,
        igstPercent: 18,
      },
    ],
    advancePaidRupees: 100,
    signatureEnabled: true,
    terms: companyProfile.defaultTerms,
    notes: companyProfile.defaultNotes,
  };

  const draft = await createDraft(ctx, baseValues);
  const finalized = await finalizeInvoice(ctx, draft.id);
  await recordPayment(ctx, finalized.id, {
    requestId: randomUUID(),
    amountRupees: 250,
    paidAt: new Date(),
    mode: "UPI",
    reference: "DEMO-UPI-001",
    note: "Seed demo payment",
  });

  await createDraft(ctx, {
    ...baseValues,
    recipientId: bengaluru._id.toString(),
    recipientName: bengaluru.name,
    recipientGstin: bengaluru.gstin ?? "",
    placeOfSupplyStateCode: "29",
    gstType: "INTER_STATE",
    issuerBillNumber: "BT-1002",
  });

  console.log(`Seeded tenant ${tenant._id}, owner ${owner.email}, one final invoice and one draft.`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
