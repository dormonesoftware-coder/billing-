"use client";
import { useSyncExternalStore } from "react";

export type Lang = "en" | "mr";

// [English, मराठी]. English is the default; Marathi is opt-in per device.
const S = {
  loading: ["Loading…", "लोड होत आहे…"],
  wrongLogin: ["Wrong email or password", "ईमेल किंवा पासवर्ड चुकीचा"],
  login: ["Sign in", "लॉगिन करा"],
  welcomeBack: ["Welcome back", "पुन्हा स्वागत आहे"],
  signInSub: ["Sign in to start billing", "बिलिंग सुरू करण्यासाठी लॉगिन करा"],
  orEmail: ["or sign in with email", "किंवा ईमेलने लॉगिन करा"],
  email: ["Email", "ईमेल"],
  password: ["Password", "पासवर्ड"],
  show: ["Show", "दाखवा"],
  hide: ["Hide", "लपवा"],
  forgot: ["Forgot password?", "पासवर्ड विसरलात?"],
  signingIn: ["Signing in…", "लॉगिन होत आहे…"],
  capsLock: ["Caps Lock is on", "Caps Lock चालू आहे"],
  noAccount: ["No account? Ask the shop owner to add you.", "खाते नाही? दुकान मालकाला तुम्हाला जोडायला सांगा."],
  resetTitle: ["Reset your password", "पासवर्ड रीसेट करा"],
  resetSub: ["Enter your email and we will send you a link to set a new password.", "तुमचा ईमेल टाका, नवीन पासवर्डसाठी आम्ही लिंक पाठवू."],
  sendLink: ["Send reset link", "रीसेट लिंक पाठवा"],
  sending: ["Sending…", "पाठवत आहे…"],
  linkSent: ["If this email has an account, a reset link is on its way. Check your inbox and spam folder.", "या ईमेलचे खाते असल्यास रीसेट लिंक पाठवली आहे. इनबॉक्स आणि स्पॅम फोल्डर तपासा."],
  backToLogin: ["← Back to sign in", "← लॉगिनवर परत"],
  newPassTitle: ["Set a new password", "नवीन पासवर्ड सेट करा"],
  newPass: ["New password", "नवीन पासवर्ड"],
  confirmPass: ["Confirm password", "पासवर्डची पुष्टी करा"],
  passMin: ["Use at least 8 characters.", "किमान 8 अक्षरे वापरा."],
  passMismatch: ["Passwords do not match.", "पासवर्ड जुळत नाहीत."],
  savePass: ["Save password", "पासवर्ड जतन करा"],
  tagline: ["Fast, simple billing for your sweet shop", "तुमच्या मिठाई दुकानासाठी जलद, सोपे बिलिंग"],
  f1: ["Bills in 3 taps", "3 टॅपमध्ये बिल"],
  f2: ["Keeps working without internet", "इंटरनेटशिवायही चालते"],
  f3: ["Cash, UPI QR and WhatsApp bills", "रोख, UPI QR आणि WhatsApp बिल"],
  google: ["Sign in with Google", "Google ने लॉगिन करा"],
  googleFailed: ["Google sign-in failed. Is this Google account added as a shop user?", "Google लॉगिन झाले नाही. हे Google खाते दुकानाचा वापरकर्ता म्हणून जोडले आहे का?"],
  logout: ["Logout", "बाहेर"],
  navBilling: ["Billing", "बिल"],
  navHistory: ["History", "जुनी बिले"],
  navReport: ["Report", "हिशोब"],
  navMenu: ["Menu", "मेनू"],
  offline: ["Offline", "ऑफलाइन"],
  notSynced: ["unsent", "बिल sync बाकी"],
  syncPending: ["sync pending", "sync बाकी"],
  bill: ["Bill", "बिल"],
  total: ["Total", "एकूण"],
  cash: ["Cash", "रोख"],
  split: ["Split", "दोन्ही"],
  thanks: ["Thank you! Visit again 🙏", "धन्यवाद! पुन्हा भेट द्या 🙏"],
  noUpi: ["UPI ID not set (NEXT_PUBLIC_UPI_ID in .env.local)", "UPI ID सेट नाही (.env.local मध्ये NEXT_PUBLIC_UPI_ID)"],
  nashta: ["Snacks", "नाश्ता"],
  farsan: ["Farsan", "फरसाण"],
  mithai: ["Sweets", "मिठाई"],
  plate: ["plate", "प्लेट"],
  piece: ["pc", "नग"],
  "250g": ["250 g", "पावशेर"],
  emptyMenu: ["Menu is empty. Check the internet or add items on the Menu page.", "मेनू रिकामा आहे. इंटरनेट तपासा किंवा मेनू पानावर पदार्थ जोडा."],
  viewBill: ["View bill", "बिल पहा"],
  itemsN: ["items", "पदार्थ"],
  tapItem: ["Tap an item", "पदार्थावर टॅप करा"],
  less: ["Less", "कमी"],
  more: ["More", "जास्त"],
  remove: ["Remove", "काढा"],
  close: ["Close", "बंद"],
  clear: ["Clear", "रद्द"],
  takePayment: ["Take payment →", "पैसे घ्या →"],
  grams: ["Grams (e.g. 350)", "ग्रॅम (उदा. 350)"],
  add: ["Add", "जोडा"],
  rupeesWorth: ["₹ worth?", "₹ किती रुपयांचे?"],
  weigh: ["weigh", "वजन करा"],
  cashGiven: ["Cash received ₹", "ग्राहकाने दिलेले ₹"],
  shortBy: ["Short by", "अजून हवे"],
  giveBack: ["Give back", "परत द्या"],
  cashPart: ["Cash part ₹", "रोख किती ₹?"],
  scanQr: ["scan the QR", "QR स्कॅन करा"],
  phone: ["Customer mobile (for WhatsApp bill, optional)", "ग्राहक मोबाईल (WhatsApp बिलासाठी, ऐच्छिक)"],
  paid: ["✓ Payment received", "✓ पैसे मिळाले"],
  savedOffline: ["No internet: bill is saved on this device and will be sent automatically.", "इंटरनेट नाही — बिल या डिव्हाइसवर जतन आहे, नंतर आपोआप पाठवले जाईल."],
  printAgain: ["🖨️ Print again", "🖨️ पुन्हा प्रिंट"],
  newBill: ["+ New bill", "+ नवीन बिल"],
  noBills: ["No bills on this day.", "या दिवशी बिल नाही."],
  cancelled: ["Cancelled", "रद्द"],
  print: ["🖨️ Print", "🖨️ प्रिंट"],
  cancelBill: ["Cancel bill", "रद्द करा"],
  cancelPrompt: ["Cancel this bill? Write the reason:", "हे बिल रद्द करायचे? कारण लिहा:"],
  sales: ["Total sales", "एकूण विक्री"],
  cashDrawer: ["Cash (drawer)", "रोख (गल्ला)"],
  bills: ["Bills", "बिले"],
  item: ["Item", "पदार्थ"],
  qtyWeight: ["Qty / weight", "नग / वजन"],
  noSales: ["No sales on this day.", "या दिवशी विक्री नाही."],
  reportNote: ["Cancelled bills are not counted.", "रद्द केलेली बिले यात मोजली जात नाहीत."],
  serverDown: ["Can't reach the server. Showing only bills saved on this device.", "सर्व्हरशी संपर्क होत नाही. फक्त या डिव्हाइसवरची बिले दाखवत आहे."],
  pendingIncluded: ["bill(s) in this report are saved on this device and not sent to the server yet.", "बिले या डिव्हाइसवर जतन आहेत, अजून सर्व्हरला पाठवली नाहीत (हिशोबात धरली आहेत)."],
  cancelFailed: ["Could not cancel: no connection to the server. Try again.", "रद्द झाले नाही: सर्व्हरशी संपर्क नाही. पुन्हा प्रयत्न करा."],
  search: ["Search item…", "पदार्थ शोधा…"],
  noMatch: ["No item matches", "असा पदार्थ नाही"],
  newItem: ["+ New item", "+ नवीन पदार्थ"],
  unitNote: ["250 g price. Bills work out 100 g, 500 g, 1 kg automatically.", "पावशेर = 250 g चा दर. बिलात 100 g, 500 g, 1 kg आपोआप मोजले जाते."],
  nameEn: ["English name", "English नाव"],
  nameMr: ["Marathi name", "मराठी नाव"],
  price: ["Price ₹", "दर ₹"],
  unit: ["Unit", "एकक"],
  section: ["Section", "विभाग"],
  order: ["Order (smaller first)", "क्रम (लहान आधी)"],
  active: ["On", "चालू"],
  save: ["Save", "जतन"],
  enterName: ["Enter a name", "नाव लिहा"],
  saved: ["saved", "जतन झाले"],
  notSaved: ["Not saved: ", "जतन झाले नाही: "],
} as const;
export type Key = keyof typeof S;

const KEY = "lang";
const listeners = new Set<() => void>();
const read = (): Lang => (localStorage.getItem(KEY) === "mr" ? "mr" : "en");

export function setLang(l: Lang) {
  localStorage.setItem(KEY, l);
  document.documentElement.lang = l;
  listeners.forEach((f) => f());
}

/** Current language + translator. Server render and first paint are English. */
export function useLang() {
  const lang = useSyncExternalStore(
    (f) => { listeners.add(f); return () => listeners.delete(f); },
    read,
    () => "en" as Lang,
  );
  return { lang, t: (k: Key) => S[k][lang === "mr" ? 1 : 0] };
}

/** Item name in the chosen language, falling back to whichever exists. */
export const nameIn = (lang: Lang, x: { name_mr?: string | null; name_en?: string | null; name?: string }) =>
  (lang === "mr" ? x.name_mr || x.name_en : x.name_en || x.name_mr) || x.name || "";
