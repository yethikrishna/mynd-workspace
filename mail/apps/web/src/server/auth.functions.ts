import { createServerFn } from "@tanstack/react-start";
import { getStartSessionUser } from "./auth.server";

export const getSessionUser = createServerFn({ method: "GET" }).handler(
  async () => getStartSessionUser(),
);
