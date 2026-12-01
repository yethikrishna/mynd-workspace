import { queryOptions } from "@tanstack/react-query";
import { getSessionUser } from "@/src/server/auth.functions";

export function sessionQueryOptions() {
  return queryOptions({
    queryKey: ["session"],
    queryFn: () => getSessionUser(),
    staleTime: 30_000,
  });
}
