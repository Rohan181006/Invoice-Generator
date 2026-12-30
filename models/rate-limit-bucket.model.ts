import { Schema, model, models, type Model } from "mongoose";

export interface IRateLimitBucket {
  _id: string;
  count: number;
  resetAt: Date;
}

const rateLimitBucketSchema = new Schema<IRateLimitBucket>(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true, min: 0 },
    resetAt: { type: Date, required: true },
  },
  { versionKey: false },
);

rateLimitBucketSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimitBucketModel =
  (models.RateLimitBucket as Model<IRateLimitBucket> | undefined) ??
  model<IRateLimitBucket>("RateLimitBucket", rateLimitBucketSchema);
