// Make a password and its hash for BOT_VIEWER_PASSWORD_HASH: `npm run viewer:hash`.
// Prints the password (give it to the bot) and the hash (put it on Railway). Run it on your own
// machine; nothing is sent anywhere.
import { generatePassword, hashPassword } from "../lib/auth/password";

const password = process.argv[2] || generatePassword();
hashPassword(password).then((hash) => {
  console.log(`password: ${password}`);
  console.log(`BOT_VIEWER_PASSWORD_HASH=${hash}`);
});
