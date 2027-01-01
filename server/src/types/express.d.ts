import type { AdminContext, AuthUser } from "./index";

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      admin?: AdminContext;
    }
  }
}

export {};
