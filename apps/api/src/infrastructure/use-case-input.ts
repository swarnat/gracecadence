/**
 * The command or query a backend use case receives first. Adapters type the
 * parsed registry input with it and pass it on unchanged.
 */
export type UseCaseInput<UseCase extends (...args: never[]) => unknown> =
  Parameters<UseCase>[0];
