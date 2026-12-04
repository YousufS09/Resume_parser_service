const authService = require('../services/authService');

exports.register = async (req, res, next) => {
  try {
    const { email, password, fullName } = req.body || {};
    const result = await authService.register({ email, password, fullName });
    res.status(201).json({ message: 'Account created', data: result });
  } catch (error) {
    next(error);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const result = await authService.login({ email, password });
    res.status(200).json({ message: 'Logged in', data: result });
  } catch (error) {
    next(error);
  }
};

exports.me = async (req, res, next) => {
  try {
    const user = await authService.getUserById(req.user.id);

    // The account was deleted after the token was issued
    if (!user) {
      return res.status(401).json({ error: { message: 'Please log in to continue.' } });
    }

    res.status(200).json({ data: { user } });
  } catch (error) {
    next(error);
  }
};
