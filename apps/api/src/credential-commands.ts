import { sessionAge } from "@gemeinde/backend/accounts";
import {
  acceptInvitationCommand,
  requestPasswordResetCommand,
  resetPasswordCommand,
  signInCommand,
  signOutCommand,
} from "@gemeinde/contracts/accounts";
import {
  answerAssignmentCommand,
  swapCommands,
} from "@gemeinde/contracts/service-planning";
import { linkAttempts, type Auth } from "./auth";
import { createCommandRegistry, registerCommand } from "./command-registry";
import type {
  ServicePlanningCommands,
  SwapUseCases,
} from "./service-planning-command";

type CredentialContext = { ip: string; previousToken?: unknown };

export const CREDENTIAL_COMMANDS = Symbol("credential commands");
export type CredentialCommands = ReturnType<typeof createCredentialCommands>;

export function createCredentialCommands(
  auth: Auth,
  services: ServicePlanningCommands,
  swaps: SwapUseCases,
) {
  return createCommandRegistry({
    "service.swap.respond-link.v1": registerCommand(
      swapCommands.respondLink,
      [],
      async (context: CredentialContext, { token, answer }) => {
        await auth.rateLimit(
          "service-swap-link:" + context.ip,
          linkAttempts.limit,
          linkAttempts.windowMs,
        );
        return swaps.respondLink(token, answer);
      },
    ),
    "accounts.sign-in.v1": registerCommand(
      signInCommand,
      [],
      async (context: CredentialContext, command) => ({
        session: await auth.signIn(command, {
          ip: context.ip,
          previousToken: context.previousToken,
        }),
        maxAge: sessionAge,
      }),
    ),
    "accounts.sign-out.v1": registerCommand(
      signOutCommand,
      [],
      (context: CredentialContext, command) =>
        auth.signOut(command, context.previousToken),
    ),
    "accounts.request-password-reset.v1": registerCommand(
      requestPasswordResetCommand,
      [],
      (context: CredentialContext, command) =>
        auth.requestPasswordReset(command, context.ip),
    ),
    "accounts.reset-password.v1": registerCommand(
      resetPasswordCommand,
      [],
      (context: CredentialContext, command) =>
        auth.resetPassword(command, context.ip),
    ),
    "accounts.accept-invitation.v1": registerCommand(
      acceptInvitationCommand,
      [],
      (context: CredentialContext, command) =>
        auth.acceptInvitation(command, context.ip),
    ),
    "service-assignments.answer-link.v1": registerCommand(
      answerAssignmentCommand.options[1],
      [],
      async (context: CredentialContext, command) => {
        await auth.rateLimit(
          "service-link:" + context.ip,
          linkAttempts.limit,
          linkAttempts.windowMs,
        );
        return services.answerLink(command);
      },
    ),
  });
}
