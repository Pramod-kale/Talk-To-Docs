export class NotFoundError extends Error {}

/** A request the user can put right. The message is shown to them. */
export class UserError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
