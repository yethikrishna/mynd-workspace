import { queryOptions } from "@tanstack/react-query";
import {
  getDefaultMailAccount,
  getFolderData,
  getMailShellData,
  getThreadData,
} from "@/src/server/mail.functions";

export function defaultMailAccountQueryOptions() {
  return queryOptions({
    queryKey: ["mail", "default-account"],
    queryFn: () => getDefaultMailAccount(),
  });
}

export function mailShellQueryOptions(accountId: string) {
  return queryOptions({
    queryKey: ["mail", "shell", accountId],
    queryFn: () => getMailShellData({ data: { accountId } }),
  });
}

export function folderQueryOptions(
  accountId: string,
  folderSegment: string,
  queryString: string,
) {
  return queryOptions({
    queryKey: ["mail", "folder", accountId, folderSegment, queryString],
    queryFn: () =>
      getFolderData({ data: { accountId, folderSegment, queryString } }),
  });
}

export function threadQueryOptions(
  accountId: string,
  folderSegment: string,
  threadId: string,
  queryString: string,
) {
  return queryOptions({
    queryKey: [
      "mail",
      "thread",
      accountId,
      folderSegment,
      threadId,
      queryString,
    ],
    queryFn: () =>
      getThreadData({
        data: { accountId, folderSegment, threadId, queryString },
      }),
  });
}
