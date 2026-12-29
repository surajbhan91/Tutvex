/**
 * Chatbot knowledge base.
 *
 * Each intent has:
 *  - phrases:  matched when ALL words of the phrase are present in the message
 *              (whole words, any order). Longer phrases score higher.
 *  - keywords: single words that add a small score on their own.
 *  - not:      if any of these words is present, the intent is skipped.
 *  - only:     the intent is used only for these roles.
 *  - prefer:   small score bonus for these roles (used to break ties).
 *  - topic:    general-topic intent, used only when no other intent matches.
 *  - answers:  default answer, optionally overridden per role.
 *
 * Write phrases in plain lowercase English / Hinglish. Spelling variants are
 * normalised by the engine (see SPELLING in chatbot.service.ts), so list the
 * canonical spelling here.
 */

export type BotRole = "guest" | "parent" | "student" | "tutor" | "admin";
export type BotLang = "en" | "hi";
export type BotAnswer = { en: string; hi: string };

export interface BotIntent {
  id: string;
  phrases: string[];
  keywords?: string[];
  not?: string[];
  only?: BotRole[];
  prefer?: BotRole[];
  /** Topic intents (classes, subjects, cities) are used only when no other intent matches. */
  topic?: boolean;
  answers: BotAnswer;
  byRole?: Partial<Record<BotRole, BotAnswer>>;
}

export const SUPPORT_PHONE = "9305275932";
export const WHATSAPP_LINK = "https://wa.me/919305275932";

const LINKS = {
  tutorRegister:
    "https://tutvex.com/tutor-flow/tutor-registration/?role=tutor&source=CHATBOT&campaign=BECOME_TUTOR",
  findTutor:
    "https://tutvex.com/find-tutor-flow/create-account/?source=CHATBOT&campaign=FIND_TUTOR",
  login: "https://tutvex.com/login",
  forgotPassword: "https://tutvex.com/forgot-password",
  pricing: "https://tutvex.com/pricing",
  findStudents: "https://tutvex.com/find-students",
  about: "https://tutvex.com/about",
  contact: "https://tutvex.com/contact",
  refund: "https://tutvex.com/refund",
};

export const OFFLINE_CITIES = [
  "meerut",
  "lucknow",
  "varanasi",
  "banaras",
  "noida",
  "prayagraj",
  "allahabad",
  "kanpur",
  "agra",
];

export const chatbotKnowledge: BotIntent[] = [
  /* ===================== TUTOR: JOINING ===================== */
  {
    id: "tutor_registration",
    phrases: [
      "become tutor",
      "become teacher",
      "join tutor",
      "join teacher",
      "join tutvex",
      "tutor registration",
      "teacher registration",
      "register tutor",
      "tutor signup",
      "tutor job",
      "teaching job",
      "tutor vacancy",
      "apply tutor",
      "want teach",
      "start teaching",
      "tutor kaise bane",
      "teacher kaise bane",
      "tutor banna",
      "teacher banna",
      "padhana chahta",
      "padhana chahti",
      "how register",
      "kaise register",
      "register kaise",
      "registration process",
      "registration kaise",
      "create id",
      "create account",
      "how create",
    ],
    keywords: ["register", "registration", "signup", "join", "apply"],
    not: ["fee", "charge", "free", "problem", "error", "already", "cant", "unable"],
    prefer: ["tutor", "guest"],
    answers: {
      en:
        "To join Tutvex as a tutor:\n" +
        "1️⃣ Register here: " + LINKS.tutorRegister + "\n" +
        "2️⃣ Complete your profile and upload your documents\n" +
        "3️⃣ Our team verifies your profile (interview within about 2 days)\n" +
        "4️⃣ After approval you start getting student leads\n\n" +
        "Registration is free.",
      hi:
        "Tutvex par tutor banne ke liye:\n" +
        "1️⃣ Yahan register karein: " + LINKS.tutorRegister + "\n" +
        "2️⃣ Profile poori karein aur documents upload karein\n" +
        "3️⃣ Hamari team profile verify karti hai (lagbhag 2 din me interview)\n" +
        "4️⃣ Approval ke baad student leads milne lagti hain\n\n" +
        "Registration free hai.",
    },
    byRole: {
      parent: {
        en: "To get a tutor for your child, please share your requirement here:\n" + LINKS.findTutor,
        hi: "Apne bachche ke liye tutor paane ke liye yahan requirement bharein:\n" + LINKS.findTutor,
      },
    },
  },

  {
    id: "registration_problem",
    phrases: [
      "already registered email",
      "email already",
      "number already",
      "already exists",
      "cant register",
      "unable register",
      "not able register",
      "register nahi ho raha",
      "registration nahi ho raha",
      "registration problem",
      "registration error",
      "registration issue",
      "otp nahi",
      "otp not",
      "wrong number",
      "wrong mobile",
      "mistake mobile",
      "mistake number",
      "galat number",
      "link not opening",
      "link open nahi",
      "link nahi khul",
      "form submit nahi",
      "page not opening",
      "invalid bata",
      "showing invalid",
    ],
    keywords: ["invalid", "otp"],
    answers: {
      en:
        "Sorry for the trouble. Please try this:\n" +
        "• If it says the email or number is already registered, your account already exists — log in here: " + LINKS.login + "\n" +
        "• Forgot the password? Reset it here: " + LINKS.forgotPassword + "\n" +
        "• Entered a wrong mobile number or the link/OTP is not working? Send your name, the correct number and a screenshot on WhatsApp " + SUPPORT_PHONE + " and our team will fix it.",
      hi:
        "Pareshani ke liye maaf kijiye. Yeh try karein:\n" +
        "• Agar likha aa raha hai ki email ya number pehle se registered hai, to aapka account ban chuka hai — yahan login karein: " + LINKS.login + "\n" +
        "• Password bhool gaye? Yahan reset karein: " + LINKS.forgotPassword + "\n" +
        "• Galat mobile number daal diya ya link/OTP kaam nahi kar raha? Apna naam, sahi number aur screenshot WhatsApp " + SUPPORT_PHONE + " par bhejein, team theek kar degi.",
    },
  },

  {
    id: "login_problem",
    phrases: [
      "cant login",
      "cannot login",
      "unable login",
      "not able login",
      "login nahi",
      "login problem",
      "login issue",
      "login error",
      "login kaise",
      "how login",
      "forgot password",
      "password bhool",
      "password reset",
      "reset password",
      "password nahi",
      "dashboard nahi khul",
      "dashboard not opening",
      "cant login dashboard",
      "not able access",
      "cant access",
      "access id",
    ],
    keywords: ["login", "password", "signin"],
    answers: {
      en:
        "To log in: " + LINKS.login + "\n" +
        "• Choose the right tab (Parent / Tutor) and use your registered email or mobile number.\n" +
        "• Forgot the password? Reset it here: " + LINKS.forgotPassword + "\n" +
        "• Still not working? Send a screenshot on WhatsApp " + SUPPORT_PHONE + " and our team will help.",
      hi:
        "Login yahan se karein: " + LINKS.login + "\n" +
        "• Sahi tab (Parent / Tutor) chunein aur registered email ya mobile number daalein.\n" +
        "• Password bhool gaye? Yahan reset karein: " + LINKS.forgotPassword + "\n" +
        "• Phir bhi nahi ho raha? Screenshot WhatsApp " + SUPPORT_PHONE + " par bhejein, team madad karegi.",
    },
  },

  {
    id: "approval_status",
    phrases: [
      "not approved",
      "approval pending",
      "approval kab",
      "kab approve",
      "approve kab",
      "approval nahi",
      "approve nahi",
      "how many days approve",
      "days approve",
      "when approved",
      "when approve",
      "application status",
      "profile status",
      "verification pending",
      "verification kab",
      "applied tutor",
      "have applied",
      "have registered",
      "already registered",
      "registered next",
      "filled next",
      "whats next",
      "what next",
      "registration ho gaya",
      "register kar liya",
      "form bhar diya",
      "form fill kar diya",
      "profile verify",
    ],
    keywords: ["approved", "approval", "approve", "status", "pending", "registered", "applied"],
    not: ["email", "fee", "charge"],
    prefer: ["tutor"],
    answers: {
      en:
        "Thanks for registering! Here is what happens next:\n" +
        "1️⃣ Make sure your profile is 100% complete and documents are uploaded\n" +
        "2️⃣ Our team reviews it and takes a short interview, usually within about 2 days\n" +
        "3️⃣ After approval you can see and unlock student leads in your dashboard\n\n" +
        "I cannot see individual application status here. If it has been more than 2 days, send your registered name and number on WhatsApp " + SUPPORT_PHONE + " and the team will check it.",
      hi:
        "Registration ke liye dhanyavaad! Aage yeh hota hai:\n" +
        "1️⃣ Profile 100% poori honi chahiye aur documents upload hone chahiye\n" +
        "2️⃣ Team profile dekhti hai aur chhota interview leti hai, aam taur par lagbhag 2 din me\n" +
        "3️⃣ Approval ke baad dashboard me student leads dikhti hain\n\n" +
        "Main yahan kisi ek application ka status nahi dekh sakta. Agar 2 din se zyada ho gaye hain, to apna registered naam aur number WhatsApp " + SUPPORT_PHONE + " par bhejein, team check kar legi.",
    },
  },

  {
    id: "tutor_selection",
    phrases: [
      "selection process",
      "selection kaise",
      "interview process",
      "interview kab",
      "interview kaise",
      "document verification",
      "documents verification",
      "kaun se documents",
      "which documents",
      "documents required",
      "documents chahiye",
    ],
    keywords: ["selection", "interview", "documents", "document", "verification", "process"],
    prefer: ["tutor", "guest"],
    answers: {
      en:
        "Tutor selection process:\n" +
        "1️⃣ Registration (free)\n" +
        "2️⃣ Interview, usually within about 2 days\n" +
        "3️⃣ Document verification (ID proof and education certificates)\n" +
        "4️⃣ Final approval\n\n" +
        "There is no charge for the interview or verification.",
      hi:
        "Tutor selection process:\n" +
        "1️⃣ Registration (free)\n" +
        "2️⃣ Interview, aam taur par lagbhag 2 din me\n" +
        "3️⃣ Documents verification (ID proof aur education certificates)\n" +
        "4️⃣ Final approval\n\n" +
        "Interview ya verification ka koi charge nahi hai.",
    },
  },

  {
    id: "tutor_wants_students",
    phrases: [
      "student chahiye",
      "students chahiye",
      "want students",
      "want student",
      "need students",
      "need student",
      "get students",
      "search students",
      "searching students",
      "find students",
      "students kaise milenge",
      "student kaise milega",
      "students kab milenge",
      "student kab milega",
      "student nahi mil",
      "mujhe student",
      "lead chahiye",
      "tuition chahiye",
      "tuition mil",
      "want tuition",
      "need tuition",
      "provide tuition",
      "provide home tuition",
      "home tuition available",
      "tuition available",
      "student available",
      "students available",
      "tuition near",
      "students near",
      "students location",
      "searching home tuition",
      "searching tuition",
      "applying tuition",
      "tuition requirement",
      "provide students",
      "connect students",
    ],
    keywords: ["leads", "lead"],
    only: ["tutor"],
    answers: {
      en:
        "📚 To get students near you:\n" +
        "1️⃣ Complete your profile 100% (subjects, classes, area, documents)\n" +
        "2️⃣ Get approved by our team\n" +
        "3️⃣ Open \"Leads Marketplace\" in your tutor dashboard — it shows student requirements matched to your city and subjects\n" +
        "4️⃣ Unlock a lead with credits to request the parent's contact\n\n" +
        "You can see live requirements here: " + LINKS.findStudents + "\n" +
        "Want our team to match you? WhatsApp your area and subjects to " + SUPPORT_PHONE + ".",
      hi:
        "📚 Apne paas ke students paane ke liye:\n" +
        "1️⃣ Profile 100% poori karein (subjects, classes, area, documents)\n" +
        "2️⃣ Team se approval lein\n" +
        "3️⃣ Tutor dashboard me \"Leads Marketplace\" kholein — wahan aapke shahar aur subjects ke hisaab se student requirements dikhti hain\n" +
        "4️⃣ Credits se lead unlock karke parent ka contact request karein\n\n" +
        "Live requirements yahan dekhein: " + LINKS.findStudents + "\n" +
        "Team se matching chahiye? Apna area aur subjects WhatsApp " + SUPPORT_PHONE + " par bhejein.",
    },
  },

  {
    id: "tutor_charges",
    phrases: [
      "registration fee",
      "registration fees",
      "registration charge",
      "registration charges",
      "joining fee",
      "joining charge",
      "any charge",
      "any charges",
      "koi charge",
      "paisa lagega",
      "paise lagenge",
      "free hai",
      "is free",
      "chargeable",
      "subscription",
      "subscription plan",
      "lead credits",
      "credits kya",
      "revenue share",
      "commission",
      "percentage",
      "invest money",
    ],
    keywords: ["credits", "credit", "plan", "plans", "free", "subscription"],
    prefer: ["tutor"],
    answers: {
      en:
        "Registration on Tutvex is free — there is no joining fee.\n" +
        "To get student leads you have two options:\n" +
        "• Lead credits / monthly plans (plans start at ₹299 per month) to unlock student requirements, or\n" +
        "• The revenue-share model with no subscription.\n\n" +
        "You can see all plans under \"Credits & Plans\" in your tutor dashboard. For details, WhatsApp " + SUPPORT_PHONE + ".",
      hi:
        "Tutvex par registration free hai — koi joining fee nahi hai.\n" +
        "Student leads paane ke do tareeke hain:\n" +
        "• Lead credits / monthly plans (plans ₹299 per month se shuru) se student requirements unlock karein, ya\n" +
        "• Bina subscription ke revenue-share model.\n\n" +
        "Saare plans tutor dashboard me \"Credits & Plans\" me dikhte hain. Zyada jaankari ke liye WhatsApp " + SUPPORT_PHONE + ".",
    },
    byRole: {
      parent: {
        en:
          "There is no registration or platform fee for parents. Browsing tutors and the demo class are free; you pay only after you confirm a tutor.\nDetails: " + LINKS.pricing,
        hi:
          "Parents ke liye koi registration ya platform fee nahi hai. Tutors dekhna aur demo class free hai; tutor confirm karne ke baad hi payment hota hai.\nDetails: " + LINKS.pricing,
      },
      student: {
        en:
          "There is no registration or platform fee for students. Browsing tutors and the demo class are free; you pay only after you confirm a tutor.\nDetails: " + LINKS.pricing,
        hi:
          "Students ke liye koi registration ya platform fee nahi hai. Tutors dekhna aur demo class free hai; tutor confirm karne ke baad hi payment hota hai.\nDetails: " + LINKS.pricing,
      },
    },
  },

  {
    id: "tutor_earning",
    phrases: [
      "tutor earning",
      "kitna kama",
      "kitna milega",
      "kitni salary",
      "how much earn",
      "how much salary",
      "kitni fees dete",
      "payment kab milega",
      "payment kab",
      "my payment",
      "mera payment",
      "payout",
      "salary kab",
      "fees get",
      "fees dete",
      "teacher paid",
      "tutor paid",
    ],
    keywords: ["earning", "earn", "salary", "income", "kamai", "kama", "paid"],
    prefer: ["tutor"],
    answers: {
      en:
        "Tutors usually earn ₹2000 to ₹8000 per student per month, depending on class, subject and location.\n" +
        "Payouts are processed to your registered bank account; you can track them under \"Earnings\" in your dashboard. For a pending payment, WhatsApp " + SUPPORT_PHONE + ".",
      hi:
        "Tutor aam taur par har student se ₹2000 se ₹8000 per month kama sakte hain; yeh class, subject aur location par depend karta hai.\n" +
        "Payout aapke registered bank account me aata hai; dashboard ke \"Earnings\" me dekh sakte hain. Pending payment ke liye WhatsApp " + SUPPORT_PHONE + ".",
    },
  },

  {
    id: "tutor_work",
    phrases: [
      "kya kaam",
      "kaam kya",
      "what work",
      "kaise padhana",
      "online kaise padhau",
      "job confirm",
      "job ke liye",
      "kaam karna",
      "kaam hoga",
    ],
    prefer: ["tutor"],
    answers: {
      en:
        "As a Tutvex tutor you teach students one-to-one, either at the student's home or online, at timings you agree with the parent. You choose your subjects, classes and area in your profile.",
      hi:
        "Tutvex tutor ke roop me aap students ko one-to-one padhate hain — student ke ghar par ya online — us timing par jo parent ke saath tay ho. Subjects, classes aur area aap apni profile me chunte hain.",
    },
  },

  {
    id: "profile_completion",
    phrases: [
      "complete profile",
      "profile complete",
      "profile kaise",
      "profile banaye",
      "edit profile",
      "update profile",
      "100 percent",
      "upload documents",
      "document upload",
    ],
    keywords: ["profile"],
    answers: {
      en:
        "To complete your profile:\n" +
        "1️⃣ Log in: " + LINKS.login + "\n" +
        "2️⃣ Open the Profile section\n" +
        "3️⃣ Fill all fields (subjects, classes, experience, location) and upload your documents\n" +
        "4️⃣ Click Save\n\n" +
        "Need help? WhatsApp " + SUPPORT_PHONE + ".",
      hi:
        "Profile complete karne ke liye:\n" +
        "1️⃣ Login karein: " + LINKS.login + "\n" +
        "2️⃣ Profile section kholein\n" +
        "3️⃣ Saari fields bharein (subjects, classes, experience, location) aur documents upload karein\n" +
        "4️⃣ Save dabayein\n\n" +
        "Madad chahiye? WhatsApp " + SUPPORT_PHONE + ".",
    },
  },

  /* ===================== PARENT / STUDENT ===================== */
  {
    id: "find_tutor",
    phrases: [
      "tutor chahiye",
      "teacher chahiye",
      "need tutor",
      "need teacher",
      "want tutor",
      "want teacher",
      "require tutor",
      "require teacher",
      "required tutor",
      "required teacher",
      "teacher required",
      "tutor required",
      "looking tutor",
      "looking teacher",
      "find tutor",
      "hire tutor",
      "book tutor",
      "tutor kaise milega",
      "home tutor",
      "home tuition",
      "online tutor",
      "tutor class",
      "teacher kid",
      "tutor kid",
      "tutor daughter",
      "teacher daughter",
      "tutor son",
      "tutor child",
      "tutor bacche",
    ],
    not: ["become", "job", "teach", "banna", "bane", "join", "apply", "padhana", "vacancy"],
    prefer: ["parent", "student", "guest"],
    answers: {
      en:
        "Sure! To get a verified tutor:\n" +
        "1️⃣ Share your requirement (class, subject, area) here: " + LINKS.findTutor + "\n" +
        "2️⃣ We match suitable tutors and arrange a free demo class\n" +
        "3️⃣ You choose the tutor you like\n\n" +
        "Prefer to talk? WhatsApp " + SUPPORT_PHONE + ".",
      hi:
        "Zaroor! Verified tutor paane ke liye:\n" +
        "1️⃣ Apni requirement (class, subject, area) yahan bharein: " + LINKS.findTutor + "\n" +
        "2️⃣ Hum sahi tutors match karke free demo class karwate hain\n" +
        "3️⃣ Jo tutor pasand aaye, use chunein\n\n" +
        "Baat karni hai? WhatsApp " + SUPPORT_PHONE + ".",
    },
  },

  {
    id: "fees",
    phrases: [
      "tutor fee",
      "tutor fees",
      "tuition fee",
      "tuition fees",
      "fees kitni",
      "kitni fees",
      "fee kitni",
      "fees kya",
      "how much fees",
      "how much fee",
      "how much cost",
      "cost of tutor",
      "cost tutor",
      "tutor cost",
      "kitna paisa",
      "kitne paise",
      "kitne rupaye",
      "per subject",
      "per month",
      "monthly fee",
      "fee structure",
    ],
    keywords: ["fees", "fee", "cost", "price", "charges", "charge", "rate"],
    not: ["registration", "register", "subscription", "joining"],
    prefer: ["parent", "student", "guest"],
    answers: {
      en:
        "Tuition fees usually range from ₹2000 to ₹8000 per month, depending on the class, subject and location.\n" +
        "There is no registration fee and the demo class is free.\n" +
        "Details: " + LINKS.pricing,
      hi:
        "Tuition fees aam taur par ₹2000 se ₹8000 per month hoti hai; yeh class, subject aur location par depend karti hai.\n" +
        "Koi registration fee nahi hai aur demo class free hai.\n" +
        "Details: " + LINKS.pricing,
    },
    byRole: {
      tutor: {
        en:
          "Registration on Tutvex is free for tutors — there is no joining fee.\n" +
          "Tutors usually earn ₹2000 to ₹8000 per student per month. To unlock student leads you can use lead credits / plans (from ₹299 per month) or the revenue-share model.",
        hi:
          "Tutors ke liye Tutvex par registration free hai — koi joining fee nahi.\n" +
          "Tutor aam taur par har student se ₹2000 se ₹8000 per month kamate hain. Student leads unlock karne ke liye lead credits / plans (₹299 per month se) ya revenue-share model le sakte hain.",
      },
    },
  },

  {
    id: "demo_class",
    phrases: ["demo class", "free class", "free demo", "trial class", "demo milegi", "demo kab", "pehle class"],
    keywords: ["demo", "trial"],
    answers: {
      en:
        "Yes, the demo class is free. 1 to 3 tutors can give a demo, and you select the one you like before paying anything.\nBook here: " + LINKS.findTutor,
      hi:
        "Haan, demo class free hai. 1 se 3 tutors demo de sakte hain, aur aap bina payment ke pasand ka tutor chunte hain.\nYahan book karein: " + LINKS.findTutor,
    },
  },

  {
    id: "subjects",
    topic: true,
    phrases: ["which subjects", "kaun se subject", "subjects available", "kya padhate", "all subjects"],
    keywords: [
      "subjects", "subject", "maths", "math", "physics", "chemistry", "biology", "science",
      "english", "hindi", "economics", "accounts", "commerce", "coding", "computer", "sst",
    ],
    prefer: ["parent", "student", "guest"],
    answers: {
      en:
        "Tutvex provides tutors for Maths, Science, Physics, Chemistry, Biology, English, Hindi, Social Science, Commerce subjects, Computer/Coding and competitive exams like JEE and NEET.",
      hi:
        "Tutvex Maths, Science, Physics, Chemistry, Biology, English, Hindi, Social Science, Commerce subjects, Computer/Coding aur JEE, NEET jaise competitive exams ke liye tutors deta hai.",
    },
  },

  {
    id: "classes_boards",
    topic: true,
    phrases: [
      "which class",
      "kaun si class",
      "which board",
      "state board",
      "up board",
      "primary class",
      "class 1",
      "class 5",
      "class 6",
      "class 8",
      "class 9",
      "class 10",
      "class 11",
      "class 12",
    ],
    keywords: ["class", "classes", "board", "cbse", "icse", "nios", "10th", "12th", "9th", "11th", "primary", "jee", "neet"],
    prefer: ["parent", "student", "guest"],
    answers: {
      en:
        "Tutvex provides one-to-one tutors for Class 1 to 12 (CBSE, ICSE and State Boards), plus JEE, NEET and other competitive exams.",
      hi:
        "Tutvex Class 1 se 12 tak (CBSE, ICSE aur State Boards) aur JEE, NEET jaise competitive exams ke liye one-to-one tutors deta hai.",
    },
  },

  {
    id: "one_to_one",
    phrases: [
      "kitne bacche",
      "kitne students",
      "how many students",
      "batch size",
      "batch me",
      "group class",
      "one to one",
      "1 to 1",
      "personal attention",
    ],
    keywords: ["batch"],
    answers: {
      en: "Tutvex classes are one-to-one — one tutor teaches one student, so your child gets full personal attention. There are no batches.",
      hi: "Tutvex ki classes one-to-one hoti hain — ek tutor ek hi student ko padhata hai, isliye poora personal attention milta hai. Batch nahi hota.",
    },
  },

  {
    id: "cities",
    topic: true,
    phrases: [
      "which city",
      "which cities",
      "kaun se sheher",
      "kaha kaha",
      "kahan kahan",
      "available in",
      "available hai",
      "service area",
      "my location",
      "my area",
      "near me",
      "nearby",
    ],
    keywords: ["city", "cities", "location", "area", "offline", "center", "centre", "branch", ...OFFLINE_CITIES, "delhi"],
    answers: {
      en:
        "Home tuition is available in Meerut, Lucknow, Varanasi, Noida, Prayagraj (Allahabad), Kanpur and Agra. Online tuition is available across India.",
      hi:
        "Home tuition Meerut, Lucknow, Varanasi, Noida, Prayagraj (Allahabad), Kanpur aur Agra me uplabdh hai. Online tuition poore India me milta hai.",
    },
  },

  {
    id: "online_offline",
    phrases: ["online or offline", "online ya offline", "online classes", "online tuition", "online padhai", "ghar pe", "ghar par", "home visit"],
    keywords: ["online"],
    answers: {
      en: "Tutvex offers both online tutoring and home tuition (the tutor comes to your home). You can choose whichever suits you.",
      hi: "Tutvex online tutoring aur home tuition (tutor aapke ghar aata hai) dono deta hai. Aap apni suvidha se chun sakte hain.",
    },
  },

  {
    id: "class_timing",
    phrases: ["class timing", "kab class", "kitne baje", "class time", "kitne din", "how many days", "kitne ghante", "how many hours"],
    keywords: ["timing", "timings", "schedule"],
    answers: {
      en: "Class timings are flexible. Days and hours are decided between you and the tutor according to both sides' availability.",
      hi: "Class timing flexible hoti hai. Din aur ghante aap aur tutor apni availability ke hisaab se tay karte hain.",
    },
  },

  {
    id: "payment_modes",
    phrases: ["payment mode", "payment method", "payment kaise", "kaise pay", "how to pay", "online payment", "pay fees"],
    keywords: ["upi", "cash", "netbanking", "payment"],
    answers: {
      en: "Payments can be made by UPI, card, net banking or bank transfer through the secure Tutvex payment page.",
      hi: "Payment UPI, card, net banking ya bank transfer se Tutvex ke secure payment page par ki ja sakti hai.",
    },
  },

  {
    id: "refund_policy",
    phrases: ["money back", "paisa wapas", "paise wapas", "cancel tuition", "tutor change", "change tutor", "replace tutor", "tutor replacement"],
    keywords: ["refund", "cancel", "cancellation", "replacement", "policy", "policies"],
    answers: {
      en:
        "If you are not satisfied with a tutor, we provide a replacement tutor. Refunds and cancellations follow the Tutvex policy: " + LINKS.refund + "\nFor a specific case, WhatsApp " + SUPPORT_PHONE + ".",
      hi:
        "Agar tutor se satisfied nahi hain to hum replacement tutor dete hain. Refund aur cancellation Tutvex policy ke hisaab se hota hai: " + LINKS.refund + "\nKisi khaas case ke liye WhatsApp " + SUPPORT_PHONE + ".",
    },
  },

  {
    id: "cashback",
    phrases: ["cash back"],
    keywords: ["cashback", "offer", "offers", "discount"],
    answers: {
      en: "You get ₹100 cashback on successful enrollment.",
      hi: "Successful enrollment par ₹100 cashback milta hai.",
    },
  },

  /* ===================== GENERAL ===================== */
  {
    id: "contact",
    phrases: [
      "call me",
      "call back",
      "callback",
      "call kar",
      "call karo",
      "can anyone call",
      "talk on whatsapp",
      "whatsapp number",
      "whatsapp par",
      "whatsapp pe",
      "msg karna",
      "text me",
      "number do",
      "number de do",
      "contact number",
      "contact details",
      "customer care",
      "baat karni",
      "talk to someone",
      "talk to agent",
      "human",
    ],
    keywords: ["contact", "support", "whatsapp", "helpline", "email", "sampark", "help", "group", "channel", "connect", "call", "talk", "number"],
    answers: {
      en:
        "You can reach the Tutvex team here:\n" +
        "📞 Call / WhatsApp: " + SUPPORT_PHONE + "\n" +
        "💬 WhatsApp chat: " + WHATSAPP_LINK + "\n" +
        "📧 Email: tutvex@gmail.com\n" +
        "Contact page: " + LINKS.contact,
      hi:
        "Tutvex team se yahan sampark karein:\n" +
        "📞 Call / WhatsApp: " + SUPPORT_PHONE + "\n" +
        "💬 WhatsApp chat: " + WHATSAPP_LINK + "\n" +
        "📧 Email: tutvex@gmail.com\n" +
        "Contact page: " + LINKS.contact,
    },
  },

  {
    id: "office_address",
    phrases: ["office address", "office kaha", "office kahan", "where office", "address kya", "your address", "head office"],
    keywords: ["address", "office"],
    answers: {
      en: "Tutvex operates from Prayagraj (Allahabad) and Noida, India. For a visit or exact address, please call or WhatsApp " + SUPPORT_PHONE + ".",
      hi: "Tutvex Prayagraj (Allahabad) aur Noida, India se kaam karta hai. Milne ya exact address ke liye " + SUPPORT_PHONE + " par call ya WhatsApp karein.",
    },
  },

  {
    id: "about",
    phrases: [
      "about tutvex",
      "about company",
      "about your company",
      "what tutvex",
      "tutvex kya karta",
      "more tutvex",
      "explain platform",
      "kya karta hai",
      "kya chal raha",
      "founder",
      "co founder",
      "owner",
      "kisne banaya",
    ],
    keywords: ["about", "company", "platform"],
    answers: {
      en:
        "Tutvex is a home tutoring platform that connects parents and students with verified tutors for one-to-one learning — at home or online. Parents get a free demo and progress tracking; tutors get student leads near them.\nMore about us: " + LINKS.about,
      hi:
        "Tutvex ek home tutoring platform hai jo parents aur students ko verified tutors se jodta hai — ghar par ya online, one-to-one padhai ke liye. Parents ko free demo aur progress tracking milti hai; tutors ko apne paas ke student leads.\nAur jaankari: " + LINKS.about,
    },
  },

  {
    id: "bot_identity",
    phrases: ["who are you", "kaun ho", "kon ho", "your name", "tumhara naam", "aapka naam", "are you bot", "are you human", "are you real"],
    answers: {
      en: "I am the Tutvex assistant 🤖. I can help with finding a tutor, fees, demo classes, tutor registration, approval and login issues. For anything else our team is on WhatsApp " + SUPPORT_PHONE + ".",
      hi: "Main Tutvex ka assistant hoon 🤖. Tutor dhoondhne, fees, demo class, tutor registration, approval aur login ki problem me madad kar sakta hoon. Baaki cheezon ke liye team WhatsApp " + SUPPORT_PHONE + " par hai.",
    },
  },

  {
    id: "company_trust",
    phrases: ["is it genuine", "genuine platform", "sahi hai", "bharosa", "company registered", "is it safe", "safe hai", "real hai"],
    keywords: ["trust", "trusted", "genuine", "fake", "fraud", "scam", "legit", "legal", "authentic", "reliable", "safe"],
    answers: {
      en:
        "Tutvex is a genuine tutoring platform. Every tutor goes through an interview and document verification before being listed, and parents can take a free demo before paying.",
      hi:
        "Tutvex ek genuine tutoring platform hai. Har tutor ka interview aur documents verification hota hai, aur parents payment se pehle free demo le sakte hain.",
    },
  },

  {
    id: "why_best",
    phrases: ["why tutvex", "why join tutvex", "why use tutvex", "why should i use", "why join", "kyu choose", "kyun choose", "why best", "better than", "kya fayda", "benefits"],
    keywords: ["rating", "reviews", "review", "feedback"],
    answers: {
      en:
        "Why Tutvex:\n✅ Verified, interviewed tutors\n✅ Free demo class before you decide\n✅ One-to-one teaching at home or online\n✅ Replacement tutor if you are not satisfied\n✅ Quick support on WhatsApp",
      hi:
        "Tutvex kyun:\n✅ Verified aur interview kiye hue tutors\n✅ Faisle se pehle free demo class\n✅ Ghar par ya online one-to-one padhai\n✅ Satisfied na hon to replacement tutor\n✅ WhatsApp par fast support",
    },
  },

  /* ===================== LIGHT / PERSONAL (students & guests only) ===================== */
  {
    id: "love_guidance",
    phrases: ["dil tut gaya", "like someone", "one sided"],
    keywords: ["pyar", "pyaar", "love", "crush", "girlfriend", "boyfriend", "relationship", "breakup", "mohabbat", "ishq", "heartbreak"],
    only: ["student", "guest"],
    answers: {
      en: "That is a normal part of life 😊, but right now studies and career deserve the most focus. Build a strong future first — the rest follows. 🚀",
      hi: "Yeh life ka normal hissa hai 😊, lekin abhi padhai aur career par focus sabse zaroori hai. Pehle future strong banao — baaki sab apne aap ho jayega. 🚀",
    },
  },
  {
    id: "mood_low",
    phrases: ["mann nahi lag raha", "man nahi lag raha", "padhai me man nahi", "akela lag raha"],
    keywords: ["sad", "depressed", "stress", "stressed", "tired", "frustrated", "lazy", "bored"],
    only: ["student", "guest"],
    answers: {
      en: "It is okay to feel low sometimes 😌. Take a short break, then start with just 5 minutes of study — small daily steps fix a lot. 💪",
      hi: "Kabhi-kabhi low feel karna normal hai 😌. Thoda break lo, phir sirf 5 minute se padhai shuru karo — roz ke chhote steps se bahut kuch theek hota hai. 💪",
    },
  },
  {
    id: "parent_distraction_concern",
    phrases: ["padhai me man nahi", "focus nahi", "child distracted", "galat sangat", "time waste", "mobile me laga"],
    keywords: ["distracted", "distraction"],
    only: ["parent"],
    answers: {
      en: "We understand 🙏. Distraction is common at this age. With a fixed routine and one-to-one guidance from a tutor, students usually regain focus quickly. A free demo is a good way to start: " + LINKS.findTutor,
      hi: "Hum samajhte hain 🙏. Is umar me distraction aam baat hai. Fixed routine aur tutor ki one-to-one guidance se bachche jaldi focus wapas paa lete hain. Free demo se shuru kar sakte hain: " + LINKS.findTutor,
    },
  },
  {
    id: "fun_roast",
    phrases: ["roast me", "roast karo", "joke sunao", "tell joke", "hasao"],
    keywords: ["roast", "joke"],
    only: ["student", "guest"],
    answers: {
      en: "Roast? 😏 Career: loading ⏳ | Homework: pending 📚 | Excuses: unlimited 😄\nLet's fix the first two — want a tutor?",
      hi: "Roast? 😏 Career: loading ⏳ | Homework: pending 📚 | Bahane: unlimited 😄\nChalo pehle do theek karte hain — tutor chahiye?",
    },
  },
];
