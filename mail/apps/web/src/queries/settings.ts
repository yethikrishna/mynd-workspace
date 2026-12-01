import { queryOptions } from "@tanstack/react-query";
import { getAccountSettingsData } from "@/src/server/settings.functions";

export function accountSettingsQueryOptions() {
  return queryOptions({
    queryKey: ["settings", "accounts"],
    queryFn: () => getAccountSettingsData(),
  });
}
