import {
  newsletterIssuesCreateCommand,
  newsletterIssuesDeleteCommand,
  newsletterIssuesGetQuery,
  newsletterIssuesListQuery,
  newsletterIssuesSendCommand,
  newsletterIssuesTestCommand,
  newsletterIssuesUpdateCommand,
  newslettersArchiveCommand,
  newslettersConfirmCommand,
  newslettersCreateCommand,
  newslettersEndCommand,
  newslettersListOwnQuery,
  newslettersListPublicQuery,
  newslettersListQuery,
  newslettersPreviewLinkQuery,
  newslettersReadImageQuery,
  newslettersRemoveAddressCommand,
  newslettersRequestCommand,
  newslettersSubscribeCommand,
  newslettersUnsubscribeCommand,
  newslettersUpdateCommand,
} from "@gemeinde/contracts/newsletters";
import type { Provider } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Access, principal } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database, sameText } from "../database";
import type { ImageFileStore } from "../infrastructure/images/files";
import { asJpeg } from "../infrastructure/images/reduce";
import {
  createIssueDelivery,
  createNewsletterMails,
  createNewsletterUpkeep,
} from "../infrastructure/newsletters/delivery";
import {
  createNewsletterUseCases,
  type NewsletterUseCases,
} from "../infrastructure/newsletters/newsletters";
import type { NewsletterPorts } from "../infrastructure/newsletters/ports";
import {
  createNewsletterDisclosure,
  createNewsletterErasure,
  createNewsletterTransfers,
  createSubscriptionUseCases,
  type SubscriptionUseCases,
} from "../infrastructure/newsletters/subscriptions";
import { Mail } from "../mail";
import {
  newsletterConfirmMail,
  newsletterMail,
  newsletterTestMail,
} from "../mail-kinds";
import { NEWSLETTER_TRANSFERS } from "../newsletters-use-cases";
import { newToken } from "../primitives";
import {
  limited,
  limitMails,
  rateLimits,
  type PublicContext,
} from "../rate-limits";
import { verifyWriteActor } from "../security";
import { IMAGE_FILES } from "./images";
import { recordProvider } from "./record-provider";
import {
  IMAGE_USAGE,
  PERSON_DISCLOSURE,
  PERSON_ERASURE,
  PUBLIC_AREAS,
} from "./tokens";

const NEWSLETTER_PORTS = Symbol("newsletter ports");
const NEWSLETTER_USE_CASES = Symbol("newsletter use cases");
const SUBSCRIPTION_USE_CASES = Symbol("newsletter subscription use cases");
export const NEWSLETTER_OPERATIONS = Symbol("newsletter operations");

type NewsletterModule = {
  newsletters: NewsletterUseCases;
  subscriptions: SubscriptionUseCases;
  auth: Auth;
};

/** Operations without sign-in, limited per client address. */
function publicOperations({
  newsletters,
  subscriptions,
  auth,
}: NewsletterModule) {
  const open =
    <Command, Result>(run: (command: Command) => Promise<Result>) =>
    (_: PublicContext, command: Command) =>
      run(command);
  const link = <Command, Result>(run: (command: Command) => Promise<Result>) =>
    limited(auth.rateLimit, rateLimits.newsletterLink, open(run));
  return {
    publicQueries: [
      operation(
        newslettersListPublicQuery,
        limited(
          auth.rateLimit,
          rateLimits.newsletterList,
          open(() => subscriptions.listPublic()),
        ),
      ),
      operation(
        newslettersReadImageQuery,
        limited(
          auth.rateLimit,
          rateLimits.newsletterImage,
          open(newsletters.readImage),
        ),
      ),
      operation(newslettersPreviewLinkQuery, link(subscriptions.previewLink)),
    ],
    credentials: [
      operation(
        newslettersRequestCommand,
        limited(
          auth.rateLimit,
          rateLimits.newsletterRequest,
          open(subscriptions.request),
        ),
      ),
      operation(newslettersConfirmCommand, link(subscriptions.confirm)),
      operation(newslettersEndCommand, link(subscriptions.end)),
    ],
  };
}

function newsletterOperations(module: NewsletterModule) {
  const { newsletters, subscriptions } = module;
  return {
    ...publicOperations(module),
    commands: [
      operation(newslettersCreateCommand, newsletters.create),
      operation(newslettersUpdateCommand, newsletters.update),
      operation(newslettersArchiveCommand, newsletters.archive),
      operation(newslettersRemoveAddressCommand, newsletters.removeAddress),
      operation(newsletterIssuesCreateCommand, newsletters.createIssue),
      operation(newsletterIssuesUpdateCommand, newsletters.updateIssue),
      operation(newsletterIssuesDeleteCommand, newsletters.deleteIssue),
      operation(newsletterIssuesTestCommand, newsletters.sendTest),
      operation(newsletterIssuesSendCommand, newsletters.sendIssue),
      operation(newslettersSubscribeCommand, subscriptions.subscribe),
      operation(newslettersUnsubscribeCommand, subscriptions.unsubscribe),
    ],
    queries: [
      operation(newslettersListQuery, newsletters.list),
      operation(newsletterIssuesListQuery, newsletters.listIssues),
      operation(newsletterIssuesGetQuery, newsletters.getIssue),
      operation(newslettersListOwnQuery, subscriptions.listOwn),
    ],
  };
}
export type NewsletterOperations = ReturnType<typeof newsletterOperations>;

/** The mails carry no contents; the delivery checks write them. */
const newsletterMails = (mail: Mail): NewsletterPorts["mails"] => {
  const empty = { subject: "", text: "" };
  const ofIssue = (issueId: string) => `${newsletterMail.prefix}:${issueId}:`;
  return {
    issue: (issueId, { subscriptionId, ...recipient }) =>
      mail.enqueue(newsletterMail.key({ issueId, subscriptionId }), {
        ...empty,
        ...recipient,
      }),
    areWaiting: (issueId) => mail.areWaiting(ofIssue(issueId)),
    cancel: (issueId) => mail.cancelWaiting(ofIssue(issueId)),
    test: (issueId, recipient) =>
      mail.enqueue(newsletterTestMail.key({ issueId, mailId: randomUUID() }), {
        ...empty,
        ...recipient,
      }),
    confirmation: (subscriptionId, recipient) =>
      mail.enqueue(
        newsletterConfirmMail.key({ subscriptionId, mailId: randomUUID() }),
        { ...empty, ...recipient },
      ),
  };
};

export const newsletterProviders: Provider[] = [
  {
    provide: NEWSLETTER_PORTS,
    inject: [Auth, Access, Mail, IMAGE_FILES],
    useFactory: (
      auth: Auth,
      access: Access,
      mail: Mail,
      files: ImageFileStore,
    ): NewsletterPorts => ({
      verify: (actor) => verifyWriteActor(auth, access, actor),
      principal: (actor) => ({
        ...principal(actor),
        personId: actor.personId,
      }),
      newToken,
      sameText,
      limitMails: (email) => limitMails(auth.rateLimit, email),
      mails: newsletterMails(mail),
      queueIssue: (issueId, startAfter) =>
        mail.queueNewsletterIssue(issueId, startAfter),
      async readImage(imageId) {
        const content = await files.read(imageId, "small");
        return content && asJpeg(content);
      },
      urls: {
        subscription: (token) =>
          mail.link("/oeffentlich/newsletter/abo", token),
        oneClick: (token) =>
          mail.page("/api/public/newsletters/unsubscribe?token=" + token),
        image: (issueId, imageId) =>
          mail.page(`/api/public/newsletter-images/${issueId}/${imageId}`),
      },
    }),
  },
  {
    provide: NEWSLETTER_USE_CASES,
    inject: [Database, NEWSLETTER_PORTS],
    useFactory: createNewsletterUseCases,
  },
  {
    provide: SUBSCRIPTION_USE_CASES,
    inject: [Database, NEWSLETTER_PORTS],
    useFactory: createSubscriptionUseCases,
  },
  {
    provide: PUBLIC_AREAS.newsletters,
    inject: [SUBSCRIPTION_USE_CASES],
    useFactory: (subscriptions: SubscriptionUseCases) => async () =>
      (await subscriptions.listPublic()).newsletters.length > 0,
  },
  {
    provide: NEWSLETTER_TRANSFERS,
    inject: [Database],
    useFactory: createNewsletterTransfers,
  },
  {
    provide: PERSON_ERASURE.newsletters,
    inject: [Database],
    useFactory: createNewsletterErasure,
  },
  {
    provide: PERSON_DISCLOSURE.newsletters,
    inject: [Database],
    useFactory: createNewsletterDisclosure,
  },
  {
    provide: IMAGE_USAGE.newsletters,
    inject: [NEWSLETTER_USE_CASES],
    useFactory: ({ imageUsage }: NewsletterUseCases) => imageUsage,
  },
  {
    provide: Symbol("newsletter jobs"),
    inject: [Database, NEWSLETTER_PORTS, Mail],
    useFactory: (db: Database, ports: NewsletterPorts, mail: Mail) => ({
      onModuleInit() {
        const mails = createNewsletterMails(db, ports);
        mail.registerDeliveryCheck(newsletterMail, mails.issue);
        mail.registerDeliveryCheck(newsletterTestMail, mails.test);
        mail.registerDeliveryCheck(newsletterConfirmMail, mails.confirmation);
      },
      async onApplicationBootstrap() {
        await mail.newsletterIssues(createIssueDelivery(db, ports));
        await mail.dailyNewsletterUpkeep(createNewsletterUpkeep(db, ports));
      },
    }),
  },
  recordProvider(
    NEWSLETTER_OPERATIONS,
    {
      newsletters: NEWSLETTER_USE_CASES,
      subscriptions: SUBSCRIPTION_USE_CASES,
      auth: Auth,
    },
    newsletterOperations,
  ),
];
