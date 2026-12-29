import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { useConfirm } from "../../confirm";
import { dateTime } from "../../date";
import type { Meeting, MeetingScope } from "../../types";

/** Values for messages that name a meeting. */
export const namedMeeting = ({ title, startsAt }: Meeting) => ({
  title,
  date: dateTime(startsAt),
});

/**
 * Removes one meeting or ends its series after a confirmation. `run` shows the
 * progress and errors where the person started; `done` follows on success.
 */
export function useMeetingArchive(
  run: (work: () => Promise<void>) => Promise<unknown>,
  done: () => Promise<void> | void,
) {
  const { t } = useI18n();
  const confirm = useConfirm();
  const texts = {
    single: (meeting: Meeting) => ({
      title: t("meetings.removeTitle"),
      message: t("meetings.removeMessage", namedMeeting(meeting)),
      action: t("meetings.remove"),
    }),
    all: () => ({
      title: t("meetings.endTitle"),
      message: t("meetings.endMessage"),
      action: t("meetings.endSeries"),
    }),
  };
  return async (meeting: Meeting, scope: MeetingScope) => {
    if (!(await confirm({ ...texts[scope](meeting), danger: true }))) return;
    await run(async () => {
      await result(
        api.PATCH("/api/meetings/{id}/archive", {
          params: { path: { id: meeting.id } },
          body: { scope },
        }),
      );
      await done();
    });
  };
}
