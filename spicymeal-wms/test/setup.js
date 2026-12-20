// Loaded before every test file (see "test" in package.json). The tests sign in as administrators with a password
// only, so the authenticator requirement (src/mfa.js) is off here, except in the tests of that feature, which turn it on.
process.env.ADMIN_MFA = process.env.ADMIN_MFA || 'off';
