import { readToken } from './auth.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Reads "Authorization: Bearer <token>" and puts the logged-in user on req.user.
export function authenticate(secret) {
  return (req, res, next) => {
    const header = req.headers.authorization ?? '';
    const user = header.startsWith('Bearer ') ? readToken(header.slice(7), secret) : null;
    if (!user) throw new HttpError(401, 'Please log in');
    req.user = user;
    next();
  };
}

export const requireRole = (role) => (req, res, next) => {
  if (req.user.role !== role) throw new HttpError(403, 'You are not allowed to do this');
  next();
};

export function errorHandler(err, req, res, next) {
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
}
