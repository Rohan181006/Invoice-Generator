import type { Types } from "mongoose";
import type { TaxType } from "@/models/recipient-particular.model";

type AddressLike = {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  stateCode?: string;
  pincode?: string;
};

type RecipientRecord = {
  _id: Types.ObjectId | string;
  name: string;
  shortForm?: string;
  gstin?: string;
  email?: string;
  phone?: string;
  address?: AddressLike;
  createdAt?: Date;
};

type ParticularRecord = {
  _id: Types.ObjectId | string;
  recipientId: Types.ObjectId | string;
  description: string;
  sacCode?: string;
  defaultTaxType: TaxType;
  defaultAmount?: number | null;
  defaultCgstRate: number;
  defaultSgstRate: number;
  defaultIgstRate: number;
  usageCount?: number;
  lastUsedAt?: Date;
};

export type RecipientSummary = {
  id: string;
  name: string;
  shortForm: string;
  gstin: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  stateCode: string;
  createdAt: string;
};

export type RecipientDetail = {
  id: string;
  name: string;
  shortForm: string;
  gstin: string;
  email: string;
  phone: string;
  address: {
    line1: string;
    line2: string;
    city: string;
    state: string;
    stateCode: string;
    pincode: string;
  };
};

export type ParticularSummary = {
  id: string;
  recipientId: string;
  description: string;
  sacCode: string;
  defaultTaxType: TaxType;
  defaultAmount: number | null;
  defaultCgstRate: number;
  defaultSgstRate: number;
  defaultIgstRate: number;
  usageCount: number;
  lastUsedAt: string;
};

export type WorkspaceParticularSummary = {
  id: string;
  description: string;
  sacCode: string;
  defaultTaxType: TaxType;
  defaultCgstRate: number;
  defaultSgstRate: number;
  defaultIgstRate: number;
  usageCount: number;
  lastUsedAt: string;
};

type WorkspaceParticularRecord = {
  _id: Types.ObjectId | string;
  description: string;
  sacCode?: string;
  defaultTaxType: TaxType;
  defaultCgstRate: number;
  defaultSgstRate: number;
  defaultIgstRate: number;
  usageCount?: number;
  lastUsedAt?: Date;
};

export function toWorkspaceParticularSummary(
  record: WorkspaceParticularRecord,
): WorkspaceParticularSummary {
  return {
    id: String(record._id),
    description: record.description,
    sacCode: record.sacCode ?? "",
    defaultTaxType: record.defaultTaxType,
    defaultCgstRate: record.defaultCgstRate,
    defaultSgstRate: record.defaultSgstRate,
    defaultIgstRate: record.defaultIgstRate,
    usageCount: record.usageCount ?? 0,
    lastUsedAt: record.lastUsedAt?.toISOString() ?? "",
  };
}

export function toRecipientSummary(record: RecipientRecord): RecipientSummary {
  return {
    id: String(record._id),
    name: record.name,
    shortForm: record.shortForm ?? "",
    gstin: record.gstin ?? "",
    email: record.email ?? "",
    phone: record.phone ?? "",
    city: record.address?.city ?? "",
    state: record.address?.state ?? "",
    stateCode: record.address?.stateCode ?? "",
    createdAt: record.createdAt?.toISOString() ?? "",
  };
}

export function toRecipientDetail(record: RecipientRecord): RecipientDetail {
  return {
    id: String(record._id),
    name: record.name,
    shortForm: record.shortForm ?? "",
    gstin: record.gstin ?? "",
    email: record.email ?? "",
    phone: record.phone ?? "",
    address: {
      line1: record.address?.line1 ?? "",
      line2: record.address?.line2 ?? "",
      city: record.address?.city ?? "",
      state: record.address?.state ?? "",
      stateCode: record.address?.stateCode ?? "",
      pincode: record.address?.pincode ?? "",
    },
  };
}

export function toParticularSummary(record: ParticularRecord): ParticularSummary {
  return {
    id: String(record._id),
    recipientId: String(record.recipientId),
    description: record.description,
    sacCode: record.sacCode ?? "",
    defaultTaxType: record.defaultTaxType,
    defaultAmount: record.defaultAmount ?? null,
    defaultCgstRate: record.defaultCgstRate,
    defaultSgstRate: record.defaultSgstRate,
    defaultIgstRate: record.defaultIgstRate,
    usageCount: record.usageCount ?? 0,
    lastUsedAt: record.lastUsedAt?.toISOString() ?? "",
  };
}
