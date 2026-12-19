import { AnyZodObject } from "zod";
import { catchAsync } from "../utils/catchAsync";

export const validateRequest = (schema: AnyZodObject) =>
  catchAsync(async (req, _res, next) => {
    const parsed = await schema.parseAsync({
      body: req.body,
      query: req.query,
      params: req.params,
      cookies: req.cookies,
    });
    req.body = parsed.body ?? req.body;
    req.query = (parsed.query as any) ?? req.query;
    req.params = (parsed.params as any) ?? req.params;
    next();
  });
