import { Schema, model, models } from "mongoose";

const terminateSchema = new Schema(
  {
    adminEmail: { type: String, required: true, unique: true, lowercase: true, trim: true },
    terminateCode: { type: String, required: true },
  },
  { timestamps: true }
);

export const Terminate = models.Terminate || model("Terminate", terminateSchema, "terminate");
