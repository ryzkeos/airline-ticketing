import type { User } from "../types/api_types";
import { api } from "./api_service";

export interface SignupInput {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  address: string;
  password: string;
}

export const auth_service = {
  me: () => api.get<User>("/auth/me"),
  login: (email: string, password: string) => api.post<User>("/auth/login", { email, password }),
  signup: (input: SignupInput) => api.post<User>("/auth/signup", input),
  logout: () => api.post<{ logged_out: boolean }>("/auth/logout"),
  update_profile: (fields: Partial<Pick<User, "first_name" | "last_name" | "phone" | "address">>) =>
    api.patch<User>("/auth/profile", fields),
  change_password: (current_password: string, new_password: string) =>
    api.post<{ changed: boolean }>("/auth/change_password", { current_password, new_password }),
  upload_avatar: (file: File) => api.upload<User>("/auth/avatar", file),
  remove_avatar: () => api.delete<User>("/auth/avatar"),
  features: () => api.get<{ password_reset: boolean }>("/auth/features"),

  // draft, not secure. only works while the backend flag is on.
  request_password_reset: (email: string) =>
    api.post<{ insecure_demo_token: string; expires_at: string; warning: string }>(
      "/auth/password_reset/request",
      { email },
    ),
  confirm_password_reset: (token: string, new_password: string) =>
    api.post<{ changed: boolean; warning: string }>("/auth/password_reset/confirm", { token, new_password }),
};
