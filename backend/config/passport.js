import dotenv from 'dotenv';

dotenv.config();

// We have migrated to native Supabase OAuth on the frontend.
// This backend passport logic is now a placeholder to satisfy existing imports without crashing.
const initializedStrategies = {
  google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  facebook: !!(process.env.FACEBOOK_CLIENT_ID && process.env.FACEBOOK_CLIENT_SECRET)
};

const passportStub = {
  initialize: () => (req, res, next) => next(),
  session: () => (req, res, next) => next(),
  serializeUser: () => {},
  deserializeUser: () => {}
};

export { initializedStrategies };
export default passportStub;
