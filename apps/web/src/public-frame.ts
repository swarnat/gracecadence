import { ref } from "vue";
import { api, result } from "./api";
import type { PublicFrame } from "./types";

const frame = ref<PublicFrame>();
let loading: Promise<void> | undefined;

/**
 * Name, links and areas of the public pages, loaded once per visit. Without
 * them the pages still work, so a failure only leaves the links out.
 */
export function usePublicFrame() {
  loading ??= result(api.GET("/api/public/frame"))
    .then((loaded) => {
      frame.value = loaded;
    })
    .catch(() => {
      loading = undefined;
    });
  return frame;
}
