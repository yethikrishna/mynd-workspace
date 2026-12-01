export type SessionUser = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  /** Mynd ID access token, present for Mynd sign-ins. */
  accessToken?: string;
};

export const demoUser: SessionUser = {
  id: "demo",
  name: "Ada Meridian",
  email: "ada@redakt.local",
  image: null,
};
