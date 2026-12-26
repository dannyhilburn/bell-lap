/* Feature flags. Everything here is public: never put a secret in this file.
   SETUP.md says what has to be done before turning a flag on. */
window.BELLLAP_CONFIG = {
  microsoftSignIn: false,
  strava: { enabled: false, clientId: '', functionUrl: '' },
  emulators: null            // tests only: { auth:'http://127.0.0.1:9099', firestore:['127.0.0.1',8080] }
};
