/**
 * ServiceError — typed error thrown by service-layer code that the route
 * handler maps to an HTTP status + envelope error code.
 *
 * Use for domain errors (e.g. CPF_DUPLICATE, NOT_FOUND, FORBIDDEN_ROLE).
 * Do NOT use for unexpected bugs — let those bubble to the Fastify error
 * handler so they become 500 + INTERNAL_ERROR.
 */
export class ServiceError extends Error {
  public readonly code: string;
  public readonly field?: string;

  constructor(code: string, message: string, field?: string) {
    super(message);
    this.name = 'ServiceError';
    this.code = code;
    this.field = field;
  }
}
