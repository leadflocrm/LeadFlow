import jwt from 'jsonwebtoken';

export const generateAccessToken = (user) => {
  return jwt.sign(
    { id: user._id, accountId: user.accountId, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '15m' }
  );
};

export const generateRefreshToken = (user, customExpiry = '7d') => {
  return jwt.sign(
    { id: user._id, accountId: user.accountId, role: user.role },
    process.env.REFRESH_SECRET || process.env.JWT_SECRET, 
    { expiresIn: customExpiry }
  );
};
