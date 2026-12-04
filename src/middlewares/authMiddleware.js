const { verifyToken } = require('../services/authService');

/**
 * Requires "Authorization: Bearer <token>". Sets req.user = { id, email }.
 * The token is checked without a database lookup; every data query is still filtered by req.user.id.
 */
const requireAuth = (req, res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  const user = scheme === 'Bearer' && token ? verifyToken(token) : null;

  if (!user) {
    return res.status(401).json({ error: { message: 'Please log in to continue.' } });
  }

  req.user = user;
  next();
};

module.exports = { requireAuth };
