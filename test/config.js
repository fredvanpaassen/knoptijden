// Firebase-instellingen per omgeving.
// De app kiest zelf: staat "/test/" in het adres (of draait hij lokaal), dan TEST, anders LIVE.
// Deze gegevens zijn niet geheim; de beveiliging zit in de databaseregels en de logins.

export const CONFIGS = {
  test: {
    apiKey: "AIzaSyC-mW1xybCtswQpbndSmV2zNVQq0GpqGnk",
    authDomain: "knoptijden-test.firebaseapp.com",
    databaseURL: "https://knoptijden-test-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "knoptijden-test",
    storageBucket: "knoptijden-test.firebasestorage.app",
    messagingSenderId: "183494625218",
    appId: "1:183494625218:web:08b33c546c3bb58e3af85b"
  },
  live: null // invullen zodra het project knoptijden-live bestaat
};

// Vaste accounts (aangemaakt in Firebase → Authentication → Users)
export const ACCOUNTS = {
  tablet: "tim+tablet@fredvanpaassen.nl",
  tv: "tim+tv@fredvanpaassen.nl"
};

export function pickEnv(loc = globalThis.location) {
  if (!loc) return "test";
  const local = ["localhost", "127.0.0.1"].includes(loc.hostname);
  return local || loc.pathname.includes("/test/") ? "test" : "live";
}
