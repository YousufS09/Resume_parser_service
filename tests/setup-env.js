// Runs before every test file (see "jest.setupFiles" in package.json).
process.env.NODE_ENV = 'test';

// Force the rule-based parser so tests are deterministic and never call the Groq API.
// dotenv does not overwrite variables that already exist, so this survives .env loading.
process.env.GROQ_API_KEY = '';

// Fixed signing secret for test tokens; never used outside tests.
process.env.JWT_SECRET = 'test-only-jwt-secret-that-is-long-enough-0123456789';

// No rate limiting in tests: they send many requests from one IP.
process.env.RATE_LIMIT_MAX = '0';
process.env.AUTH_RATE_LIMIT_MAX = '0';

// Load TEST_DB_URL (and anything else) from .env. In test mode the app only connects to TEST_DB_URL.
require('dotenv').config({ quiet: true });
