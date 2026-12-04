const express = require('express');
const router = express.Router();
const { createRateLimiter } = require('../middlewares/rateLimit');
const { requireAuth } = require('../middlewares/authMiddleware');
const authController = require('../controllers/authController');

// Slows down password guessing (default: 20 attempts per IP per 15 minutes)
const authLimiter = createRateLimiter({
  windowMs: Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
  max: Number(process.env.AUTH_RATE_LIMIT_MAX ?? 20),
});

// POST /api/auth/register - Creates an account and returns { user, token }
router.post('/register', authLimiter, authController.register);

// POST /api/auth/login - Returns { user, token }
router.post('/login', authLimiter, authController.login);

// GET /api/auth/me - Returns the logged-in user
router.get('/me', requireAuth, authController.me);

module.exports = router;
