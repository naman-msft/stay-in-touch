// Where the stay-in-touch form sends what people type. It never goes anywhere else.
//
// appsScriptUrl: the Google Apps Script web app URL (Deploy > Web app). It ends in /exec.
//   Set:   the form posts the details to that script, which adds a row to the private Google
//          Sheet and emails naman10parikh@gmail.com.
//   Empty: the form opens the visitor's email app with a pre-filled message to
//          naman10parikh@gmail.com, and they press Send.
// Anything other than a https://script.google.com/.../exec address is ignored (email is used).
window.STAY_IN_TOUCH = {
  mode: 'static',
  appsScriptUrl: '',
};
