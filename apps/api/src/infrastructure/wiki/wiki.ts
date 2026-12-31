import {
  createArea,
  createPage,
  deleteArea,
  deleteHistory,
  deletePage,
  getPage,
  getVersion,
  listAreaGroups,
  listAreas,
  listPageOptions,
  listPages,
  listVersions,
  pageImageUses,
  readsPageWithImage,
  restorePage,
  updateArea,
  updatePage,
  type AreaTransaction,
  type PageTransaction,
  type WikiActor,
  type WikiReads,
} from "@gemeinde/backend/wiki";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { ImageUsage } from "@gemeinde/contracts/images";
import type { WikiDatabase, WikiPorts } from "./ports";
import { wikiReads } from "./reads";
import { wikiWrites } from "./writes";

type Writes = {
  inTransaction<T>(
    work: (tx: AreaTransaction & PageTransaction) => Promise<T>,
  ): Promise<T>;
};

export function createWikiUseCases(db: WikiDatabase, ports: WikiPorts) {
  const writes = (actor: AccountActor): Writes => ({
    inTransaction: (work) =>
      db.writeOwned(
        "wiki",
        actor.personId,
        (tx) => work(wikiWrites(tx, ports, actor)),
        ports.verify(actor),
      ),
  });
  /** Hands the use case its rights and the transaction. */
  const command =
    <Command, Result>(
      run: (actor: WikiActor, command: Command, port: Writes) => Result,
    ) =>
    (actor: AccountActor, input: Command) =>
      run(ports.principal(actor), input, writes(actor));
  const query =
    <Query, Result>(
      run: (actor: WikiActor, query: Query, port: WikiReads) => Promise<Result>,
    ) =>
    (actor: AccountActor, input: Query) =>
      db.readOwned("wiki", (tx) =>
        run(ports.principal(actor), input, wikiReads(tx, db, ports, actor)),
      );
  return {
    createArea: command(createArea),
    updateArea: command(updateArea),
    deleteArea: command(deleteArea),
    createPage: command(createPage),
    updatePage: command(updatePage),
    restorePage: command(restorePage),
    deleteHistory: command(deleteHistory),
    deletePage: command(deletePage),
    listAreas: query((actor, _query: unknown, port) => listAreas(actor, port)),
    listGroups: query((actor, _query: unknown, port) =>
      listAreaGroups(actor, port),
    ),
    listPages: query(listPages),
    listOptions: query(listPageOptions),
    getPage: query(getPage),
    listVersions: query(listVersions),
    getVersion: query(getVersion),
    /** Lets the readers of a page see its images. */
    imageUsage: {
      readable: query(readsPageWithImage),
      uses: query(pageImageUses),
    } satisfies ImageUsage,
  };
}
export type WikiUseCases = ReturnType<typeof createWikiUseCases>;
