export {
  createArea,
  deleteArea,
  updateArea,
  type AreaTransaction,
} from "./application/areas.js";
export type { WikiActor, WikiGroup } from "./application/capabilities.js";
export {
  createPage,
  deleteHistory,
  deletePage,
  restorePage,
  updatePage,
  type NewVersion,
  type PageTransaction,
} from "./application/pages.js";
export {
  getPage,
  getVersion,
  listAreaGroups,
  listAreas,
  listPageOptions,
  listPages,
  listVersions,
  pageImageUses,
  readsPageWithImage,
  type WikiReads,
} from "./application/queries.js";
