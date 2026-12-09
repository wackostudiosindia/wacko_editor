/* Wacko Editor — Hinglish: Hindi written in Roman letters, the way people type
   it ("kya scene hai", "main aa raha hoon"). Whisper writes Hindi speech in
   Devanagari; romanize() turns each word into casual Roman Hindi: common words
   from a word list, the rest letter by letter with the inherent "a" dropped
   where Hindi speakers drop it (kamra, samajh, karna), English loanwords that
   Whisper spelled in Devanagari back in English (वीडियो → video). Words already
   in Latin letters are left as they are. Zero dependencies; browser global
   WackoHinglish, or require("./hinglish"). */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WackoHinglish = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const WORDS = {
    "है": "hai", "हैं": "hain", "नहीं": "nahi", "नही": "nahi", "क्या": "kya", "मैं": "main", "में": "mein", "मुझे": "mujhe", "मुझको": "mujhko",
    "तुम": "tum", "तुम्हें": "tumhe", "आप": "aap", "आपको": "aapko", "हम": "hum", "हमें": "humein", "यह": "yeh", "ये": "ye", "वह": "woh", "वो": "wo",
    "और": "aur", "भी": "bhi", "तो": "toh", "कि": "ki", "की": "ki", "का": "ka", "के": "ke", "को": "ko", "से": "se", "पर": "par", "एक": "ek",
    "था": "tha", "थी": "thi", "थे": "the", "हो": "ho", "हूँ": "hoon", "हूं": "hoon", "रहा": "raha", "रही": "rahi", "रहे": "rahe", "कर": "kar",
    "करना": "karna", "करो": "karo", "करें": "karein", "करते": "karte", "करता": "karta", "करती": "karti", "कुछ": "kuch", "सब": "sab", "सबसे": "sabse",
    "बहुत": "bahut", "अच्छा": "accha", "अच्छी": "acchi", "अच्छे": "acche", "ठीक": "theek", "हाँ": "haan", "हां": "haan", "जी": "ji", "यार": "yaar",
    "भाई": "bhai", "क्यों": "kyun", "कैसे": "kaise", "कैसा": "kaisa", "कहाँ": "kahan", "कहां": "kahan", "कौन": "kaun", "कब": "kab", "अब": "ab",
    "जब": "jab", "फिर": "phir", "लेकिन": "lekin", "मेरा": "mera", "मेरी": "meri", "मेरे": "mere", "तेरा": "tera", "तेरी": "teri", "तेरे": "tere",
    "अपना": "apna", "अपनी": "apni", "अपने": "apne", "उसका": "uska", "उसकी": "uski", "उसके": "uske", "इसका": "iska", "इसकी": "iski", "इस": "is",
    "उस": "us", "वाला": "wala", "वाली": "wali", "वाले": "wale", "दोस्तों": "doston", "दोस्त": "dost", "आज": "aaj", "कल": "kal", "बात": "baat",
    "काम": "kaam", "पता": "pata", "चलो": "chalo", "देखो": "dekho", "देख": "dekh", "सकते": "sakte", "सकता": "sakta", "सकती": "sakti", "गया": "gaya",
    "गई": "gayi", "गयी": "gayi", "गए": "gaye", "दिया": "diya", "लिया": "liya", "होता": "hota", "होती": "hoti", "होगा": "hoga", "होगी": "hogi",
    "जाता": "jata", "जाती": "jati", "जा": "ja", "आ": "aa", "आता": "aata", "आज़": "aaj", "क्योंकि": "kyunki", "मतलब": "matlab", "सच": "sach",
    "ज़्यादा": "zyada", "ज्यादा": "zyada", "थोड़ा": "thoda", "पहले": "pehle", "बाद": "baad", "साथ": "saath", "लोग": "log", "लोगों": "logon",
    "वीडियो": "video", "चैनल": "channel", "सब्सक्राइब": "subscribe", "लाइक": "like", "शेयर": "share", "कमेंट": "comment", "प्लीज़": "please",
    "प्लीज": "please", "थैंक": "thank", "थैंक्स": "thanks", "यू": "you", "ओके": "okay", "सो": "so", "एंड": "and", "बट": "but", "बेल": "bell",
    "आइकन": "icon", "लिंक": "link", "फोन": "phone", "फ़ोन": "phone", "गाइज़": "guys", "गाइज": "guys", "हेलो": "hello", "हैलो": "hello", "बाय": "bye",
    "ज़िंदगी": "zindagi", "जिंदगी": "zindagi", "नमस्ते": "namaste", "समझ": "samajh", "चाहते": "chahte", "चाहिए": "chahiye", "बोलो": "bolo",
  };
  const C = { "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "ng", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "ny", "ट": "t", "ठ": "th",
    "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n", "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
    "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h", "क़": "q", "ख़": "kh", "ग़": "gh", "ज़": "z", "फ़": "f",
    "ड़": "d", "ढ़": "dh", "य़": "y", "ऱ": "r", "ळ": "l" };
  const NUKTA = { "क": "क़", "ख": "ख़", "ग": "ग़", "ज": "ज़", "फ": "फ़", "ड": "ड़", "ढ": "ढ़", "य": "य़" };
  const V = { "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o", "ऍ": "e" };
  const M = { "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e" };
  const LABIAL = new Set(["प", "फ", "ब", "भ", "म"]);
  const DEV = /[ऀ-ॿ]/;

  /** One Devanagari word → Roman Hindi. */
  function word(w) {
    const bare = w.replace(/[।॥.,!?;:"'“”‘’()]+$/u, ""), tail = w.slice(bare.length).replace(/[।॥]/g, ".");
    if (WORDS[bare]) return WORDS[bare] + tail;
    const ch = [...bare.normalize("NFC")];
    // syllables: {c: consonant roman | null, v: vowel roman | "a" (inherent) | "" (virama), nasal}
    const syl = [];
    for (let i = 0; i < ch.length; i++) {
      let x = ch[i];
      if (ch[i + 1] === "़" && NUKTA[x]) { x = NUKTA[x]; i++; }
      if (C[x] != null) { syl.push({ c: C[x], v: "a", cons: x, nasal: "" }); continue; }
      const last = syl[syl.length - 1];
      if (M[x] != null && last && last.c != null && last.v === "a") { last.v = M[x]; last.matra = true; continue; }
      if (x === "्" && last && last.c != null) { last.v = ""; continue; }
      if (x === "ं" || x === "ँ") { if (last) last.nasal = "n"; continue; }
      if (x === "ः") { if (last) last.nasal = "h"; continue; }
      if (V[x] != null) { syl.push({ c: null, v: V[x], nasal: "" }); continue; }
      if (/[०-९]/.test(x)) { syl.push({ c: String("०१२३४५६७८९".indexOf(x)), v: "", nasal: "" }); continue; }
      syl.push({ c: x, v: "", nasal: "", raw: true });
    }
    // drop the inherent a: at the end of the word, and in V C a C V (karna, samajh, matlab)
    const n = syl.length, last = syl[n - 1];
    if (n > 1 && last.c != null && last.v === "a" && !last.matra && !last.nasal) last.v = "";
    for (let i = n - 2; i >= 1; i--) {   // right to left, as the rule runs: samajhna, not samjhana
      const s = syl[i], prev = syl[i - 1], next = syl[i + 1];
      if (s.c == null || s.v !== "a" || s.matra || s.nasal) continue;
      if (prev.v !== "" && next.c != null && next.v !== "") s.v = "";
    }
    let out = "";
    syl.forEach((s, i) => {
      const next = syl[i + 1];
      let v = s.v;
      if (i === n - 1 && v === "aa" && n > 1) v = "a";        // final ा: kya, tha, accha
      else if (i === n - 1 && v === "ee" && n > 1) v = "i";   // final ी: nahi, bhi, ladki
      else if (i === n - 1 && v === "oo" && n > 1) v = "u";
      let nas = s.nasal;
      if (nas === "n" && next && LABIAL.has(next.cons)) nas = "m";
      out += (s.c || "") + v + nas;
    });
    out = out.replace(/([bcdfghjklmnpqrstvwxyz])\1\1+/g, "$1$1");
    return out + tail;
  }
  /** Text (a word or a sentence) → Hinglish; Latin text passes through. */
  function romanize(text) {
    return String(text).split(/(\s+)/).map((w) => (DEV.test(w) ? word(w) : w)).join("");
  }
  return { romanize, word, hasDevanagari: (s) => DEV.test(String(s)), WORDS };
});
