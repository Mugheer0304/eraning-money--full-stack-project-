import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";

function validate(schema: ZodType, source: "body" | "query" | "params") {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const data = schema.parse(req[source]);
    // Attach parsed (coerced/typed) values back onto the request.
    (req as unknown as Record<string, unknown>)[source] = data;
    next();
  };
}

export const validateBody = (schema: ZodType) => validate(schema, "body");
export const validateQuery = (schema: ZodType) => validate(schema, "query");
export const validateParams = (schema: ZodType) => validate(schema, "params");
