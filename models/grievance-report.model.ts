import { Schema, model, models, type Model, type Types } from "mongoose";

export interface IGrievanceReport {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  tenantId?: Types.ObjectId;
  email: string;
  subject: string;
  message: string;
  referenceCode: string;
  status: "OPEN" | "RESOLVED";
  createdAt: Date;
  updatedAt: Date;
}

const grievanceReportSchema = new Schema<IGrievanceReport>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: false, index: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    subject: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    referenceCode: { type: String, required: true, unique: true },
    status: { type: String, enum: ["OPEN", "RESOLVED"], required: true, default: "OPEN" },
  },
  { timestamps: true },
);

grievanceReportSchema.index({ userId: 1, createdAt: -1 });

export const GrievanceReportModel =
  (models.GrievanceReport as Model<IGrievanceReport> | undefined) ??
  model<IGrievanceReport>("GrievanceReport", grievanceReportSchema);
