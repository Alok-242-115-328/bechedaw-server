import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import * as svc from "./order.service";

export const create = catchAsync(async (req, res) => sendResponse(res, 201, "Order created", await svc.createOrder(req.user!.id, req.body)));
export const mine = catchAsync(async (req, res) => sendResponse(res, 200, "Orders fetched", await svc.myOrders(req.user!.id)));
export const sellerOrders = catchAsync(async (req, res) => sendResponse(res, 200, "Seller orders fetched", await svc.sellerOrders(req.user!.id)));
export const getById = catchAsync(async (req, res) => sendResponse(res, 200, "Order fetched", await svc.getOrderById(req.user!.id, String(req.params.id), req.user!.role === "admin")));
export const adminList = catchAsync(async (_req, res) => sendResponse(res, 200, "Orders fetched", await svc.adminListOrders()));
export const updateStatus = catchAsync(async (req, res) => sendResponse(res, 200, "Order updated", await svc.updateOrderStatus(req.user!.id, String(req.params.id), req.body.status, req.user!.role)));
export const adminRefund = catchAsync(async (req, res) => sendResponse(res, 200, "Order refunded", await (await import("../payments/payment.service")).adminRefundOrder(String(req.params.id))));
export const adminDelete = catchAsync(async (req, res) => sendResponse(res, 200, "Order deleted", await svc.deleteAdminOrder(String(req.params.id))));
export const setTerminateCode = catchAsync(async (req, res) => sendResponse(res, 200, "Terminate code updated", await svc.setTerminateCode(req.body)));
export const terminateOrders = catchAsync(async (req, res) => res.status(200).json(await svc.terminateOrderHistory({ ...req.body, authEmail: req.user!.email })));
