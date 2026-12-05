import 'express';

export interface AuthContext {
  ownerId: string;
  email: string;
  restaurantId: string;
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: AuthContext;
    }
  }
}
