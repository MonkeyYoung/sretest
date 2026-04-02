export type UserRole = "admin" | "viewer";

export type AuthUser = {
  username: string;
  role: UserRole;
};

export type AuthResponse = {
  user: AuthUser;
};
