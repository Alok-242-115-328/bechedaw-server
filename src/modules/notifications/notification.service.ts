import { Notification } from "./notification.model";
import { User } from "../users/user.model";
import { AppError } from "../../utils/AppError";

export async function myNotifications(authId: string) {
  const user = await User.findOne({ authId });
  if (!user) throw new AppError(404, "User not found");
  return Notification.find({ user: user._id }).sort({ createdAt: -1 }).limit(50);
}
export async function markRead(authId: string, id: string) {
  const user = await User.findOne({ authId });
  if (!user) throw new AppError(404, "User not found");
  return Notification.findOneAndUpdate({ _id: id, user: user._id }, { isRead: true }, { new: true });
}
