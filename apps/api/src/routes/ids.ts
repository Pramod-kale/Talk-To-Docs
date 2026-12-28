import { z } from "zod";
import { NotFoundError } from "../errors.js";

/** An id from the address. Anything that can't be an id is treated as not found. */
export function idFrom(value: unknown): string {
  const id = z.uuid().safeParse(value);
  if (!id.success) throw new NotFoundError();
  return id.data;
}
