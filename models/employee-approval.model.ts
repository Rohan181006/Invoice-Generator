import { Schema, model, models, type Model, type Types } from "mongoose";

interface IEmployeeApproval {
  email: string;
  tenantId: Types.ObjectId;
  approvedBy: Types.ObjectId;
}

const schema = new Schema<IEmployeeApproval>({
  email: { type: String, required: true, unique: true, trim: true, lowercase: true },
  tenantId: { type: Schema.Types.ObjectId, required: true, index: true },
  approvedBy: { type: Schema.Types.ObjectId, required: true },
}, { timestamps: true });

export const EmployeeApprovalModel =
  (models.EmployeeApproval as Model<IEmployeeApproval> | undefined) ??
  model<IEmployeeApproval>("EmployeeApproval", schema);
