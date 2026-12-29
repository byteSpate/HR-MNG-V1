import type { Guide, GuideStep, Words } from "./run"

/**
 * Every in-app guide. A new feature needs a new list here, the same steps in
 * `server/src/modules/guide/guide.steps.ts`, and `data-guide` names on its page.
 * Button names stay in English in both languages, because that is what is on the screen.
 */
const w = (en: string, bn: string): Words => ({ en, bn })

/** The guide's own words. */
export const UI = {
  start: w("Start here", "এখান থেকে শুরু করুন"),
  showMe: w("Show me", "দেখিয়ে দিন"),
  showAgain: w("Show again", "আবার দেখান"),
  allDone: w("You finished every step", "আপনার সব ধাপ শেষ"),
  allDoneAbout: w("To see the steps again, press the ? at the top.", "আবার দেখতে চাইলে ওপরের ? চাপুন।"),
  close: w("Close", "বন্ধ করুন"),
  next: w("Next", "পরেরটা"),
  back: w("Back", "আগেরটা"),
  finish: w("Done", "শেষ"),
  skip: w("Skip", "বাদ দিন"),
  finished: w("Step done", "ধাপ শেষ"),

  thisPage: w("How this page works", "এই পেজ কীভাবে কাজ করে"),
  everyPage: w("Every other page has its own short guide. Press the ? at the top.", "অন্য সব পেজেরও ছোট গাইড আছে। ওপরের ? চাপুন।"),

  nothingYet: w("Nothing to do yet", "এখন কিছু করতে হবে না"),
  nothingYetAbout: w(
    "HR will write your targets. You will get a notice on the bell when they are ready. Your steps will start then.",
    "HR আপনার টার্গেট লিখবে। তৈরি হলে বেলে নোটিশ পাবেন। তখন আপনার ধাপগুলো শুরু হবে।"
  ),

  noScorecard: w("Opens after HR starts your scorecard.", "HR আপনার স্কোরকার্ড শুরু করলে এই ধাপ খুলবে।"),
  nothingCounted: w("Opens when the app has counted something for you.", "অ্যাপ আপনার কিছু গুনলে এই ধাপ খুলবে।"),
  nothingToAdd: w("Opens when there is a result you can add.", "যোগ করার মতো ফলাফল থাকলে এই ধাপ খুলবে।"),
  nothingToAnswer: w("Opens after HR checks a month.", "HR কোনো মাস যাচাই করলে এই ধাপ খুলবে।"),
  noPeriod: w("Make a period first.", "আগে একটা পিরিয়ড বানান।"),
  noDraft: w("Add a person first.", "আগে একজনকে যোগ করুন।"),
  noFullDraft: w("Write KPIs of exactly 100 marks first.", "আগে ঠিক ১০০ মার্কসের KPI লিখুন।"),
  noResult: w("Opens when somebody sends a result.", "কেউ ফলাফল পাঠালে এই ধাপ খুলবে।"),
  noFinal: w("Opens when HR saves a final score.", "HR কোনো ফাইনাল স্কোর সেভ করলে এই ধাপ খুলবে।"),
  noTeam: w("Opens after HR starts a scorecard for your team.", "HR আপনার টিমের কারো স্কোরকার্ড শুরু করলে এই ধাপ খুলবে।"),
} satisfies Record<string, Words>

const openPerson = w("Press the lit name", "আলো করা নামে চাপুন")

const HR_STEPS: GuideStep[] = [
  {
    id: "period",
    name: w("Make a period", "পিরিয়ড বানান"),
    about: w("The dates people are measured over", "কোন তারিখ থেকে কোন তারিখ মাপা হবে"),
    stops: [
      { at: "new-period", say: w("Everything starts with a period.", "সবকিছুর শুরু পিরিয়ড দিয়ে।"), press: w("Press New period", "New period চাপুন") },
      {
        at: "period-window",
        say: w("The dates cannot change after somebody is added.", "কাউকে যোগ করার পর তারিখ আর বদলানো যায় না।"),
        press: w("Write a name and two dates, then press Save", "নাম আর দুটো তারিখ দিয়ে Save চাপুন"),
      },
    ],
  },
  {
    id: "person",
    name: w("Add a person", "একজনকে যোগ করুন"),
    about: w("They cannot see it yet", "তিনি এখনো কিছু দেখতে পাবেন না"),
    stops: [
      {
        at: "add-person",
        say: w("Each person gets one scorecard in a period.", "এক পিরিয়ডে একজনের একটাই স্কোরকার্ড।"),
        press: w("Press Add a person", "Add a person চাপুন"),
      },
      {
        at: "person-window",
        say: w("The next page is where you write the KPIs.", "এর পরের পেজে KPI লিখবেন।"),
        press: w("Choose a person, then press Add and set KPIs", "একজনকে বেছে Add and set KPIs চাপুন"),
      },
    ],
  },
  {
    id: "kpis",
    name: w("Write the KPIs", "KPI লিখুন"),
    about: w("The marks must add up to 100", "মোট মার্কস ঠিক ১০০ হতে হবে"),
    stops: [
      { at: "draft-row", say: w("A draft is a scorecard you can still write.", "Draft মানে এই স্কোরকার্ড এখনো লেখা যায়।"), press: openPerson },
      { at: "add-kpi", say: w("A scorecard is a list of KPIs.", "স্কোরকার্ড মানে কয়েকটা KPI-এর তালিকা।"), press: w("Press Add a KPI", "Add a KPI চাপুন") },
      {
        at: "kpi-line",
        say: w(
          "Write the name, the target and the marks. The app can count some work by itself. Choose that under Who counts it.",
          "নাম, টার্গেট আর মার্কস লিখুন। কিছু কাজ অ্যাপ নিজেই গোনে। Who counts it থেকে সেটা বেছে নিন।"
        ),
      },
      {
        at: "kpi-editor",
        say: w("The person still cannot see it after you save.", "সেভ করার পরও মানুষটি এটা দেখতে পাবেন না।"),
        press: w("Add KPIs until the marks are 100, then press Save", "মোট ১০০ মার্কস হওয়া পর্যন্ত KPI যোগ করে Save চাপুন"),
      },
    ],
  },
  {
    id: "start",
    name: w("Start the scorecard", "স্কোরকার্ড শুরু করুন"),
    about: w("Now the person can see it", "এখন মানুষটি দেখতে পাবেন"),
    stops: [
      { at: "ready-row", say: w("This scorecard has 100 marks. It can start.", "এই স্কোরকার্ডে ১০০ মার্কস আছে। এটা শুরু করা যায়।"), press: openPerson },
      {
        at: "start-card",
        say: w(
          "After this, a change needs a reason. The old target stays in the history.",
          "এর পরে কিছু বদলাতে হলে কারণ লিখতে হবে। পুরোনো টার্গেট ইতিহাসে থাকবে।"
        ),
        press: w("Press Start and show to the person", "Start and show to the person চাপুন"),
      },
    ],
  },
  {
    id: "check",
    name: w("Check a result", "একটা ফলাফল যাচাই করুন"),
    about: w("It counts only after you accept it", "আপনি মানলে তবেই এটা গোনা হবে"),
    stops: [
      { at: "waiting-row", say: w("This person sent a result.", "এই মানুষটি একটা ফলাফল পাঠিয়েছেন।"), press: openPerson },
      {
        at: "check-results",
        say: w("The result does not count until you accept it.", "আপনি না মানা পর্যন্ত এই ফলাফল গোনা হবে না।"),
        press: w("Press Check results", "Check results চাপুন"),
      },
      {
        at: "entries-window",
        say: w("Open the proof first. If you refuse, you must write why.", "আগে প্রমাণটা খুলে দেখুন। না মানলে কারণ লিখতে হবে।"),
        press: w("Press Accept or Refuse", "Accept বা Refuse চাপুন"),
      },
    ],
  },
]

export const GUIDES = {
  "kpi-me": {
    title: w("How My KPI works", "My KPI কীভাবে কাজ করে"),
    steps: [
      {
        id: "score",
        name: w("Understand your score", "নিজের স্কোর বুঝুন"),
        about: w("What your marks mean", "মার্কসের মানে কী"),
        stops: [
          {
            at: "marks-now",
            say: w("These are your marks. Only KPIs that have a result are counted here.", "এটা আপনার মার্কস। যেসব KPI-এর ফলাফল এসেছে, শুধু সেগুলো এখানে গোনা হয়।"),
          },
          {
            at: "kpi-table",
            say: w(
              "Each line is one KPI. You see the target, your result and your marks. \"Not yet\" is not a zero. It means there is no result yet.",
              "প্রতিটা লাইন একটা KPI। এখানে টার্গেট, আপনার ফলাফল আর মার্কস দেখা যায়। \"Not yet\" মানে শূন্য নয়। এর মানে এখনো ফলাফল আসেনি।"
            ),
          },
        ],
      },
      {
        id: "proof",
        name: w("See what is behind a number", "সংখ্যার পেছনে কী আছে দেখুন"),
        about: w("Check that the app counted right", "অ্যাপ ঠিক গুনেছে কি না মিলিয়ে নিন"),
        stops: [
          { at: "open-proof", say: w("An underlined number can be opened.", "দাগ দেওয়া সংখ্যা খোলা যায়।"), press: w("Press the lit number", "আলো করা সংখ্যায় চাপুন") },
          {
            at: "proof-window",
            say: w("These records were counted. If one is missing, tell your Sales Admin.", "এই রেকর্ডগুলো গোনা হয়েছে। কোনোটা বাদ পড়লে Sales Admin-কে জানান।"),
          },
        ],
      },
      {
        id: "add",
        name: w("Add your own result", "নিজের ফলাফল যোগ করুন"),
        about: w("For work the app cannot count", "যে কাজ অ্যাপ নিজে গুনতে পারে না"),
        stops: [
          {
            at: "add-or-see",
            say: w("The app cannot count this work. You add it yourself.", "এই কাজ অ্যাপ নিজে গুনতে পারে না। এটা আপনাকে যোগ করতে হবে।"),
            press: w("Press Add or see", "Add or see চাপুন"),
          },
          { at: "add-result", say: w("Every result you sent is in this window.", "আপনার পাঠানো সব ফলাফল এই উইন্ডোতে থাকে।"), press: w("Press Add a result", "Add a result চাপুন") },
          {
            at: "result-form",
            say: w("HR gets a notice. Your marks change after HR accepts it.", "HR একটা নোটিশ পাবে। HR মেনে নিলে আপনার মার্কস বদলাবে।"),
            press: w("Fill it in with a link to your proof, then press Send to HR", "প্রমাণের লিংকসহ লিখে Send to HR চাপুন"),
          },
        ],
      },
      {
        id: "reply",
        name: w("Answer HR", "HR-কে উত্তর দিন"),
        about: w("HR checks every month", "HR প্রতি মাস যাচাই করে"),
        stops: [
          {
            at: "open-check",
            say: w("HR checked your marks. You can read it here.", "HR আপনার মার্কস যাচাই করেছে। এখানে সেটা পড়া যায়।"),
            press: w("Press the lit button", "আলো করা বাটনে চাপুন"),
          },
          {
            at: "answer-form",
            say: w("If you do not agree, write why. You can answer only once.", "একমত না হলে কারণ লিখুন। উত্তর একবারই দেওয়া যায়।"),
            press: w("Press I agree or I do not agree", "I agree বা I do not agree চাপুন"),
          },
        ],
      },
    ],
  },
  "kpi-hr": { title: w("How KPI scorecards work", "KPI স্কোরকার্ড কীভাবে কাজ করে"), steps: HR_STEPS },
  "kpi-admin": {
    title: w("How KPI scorecards work", "KPI স্কোরকার্ড কীভাবে কাজ করে"),
    steps: [
      ...HR_STEPS,
      {
        id: "again",
        name: w("Open a final score again", "ফাইনাল স্কোর আবার খুলুন"),
        about: w("Only when something was wrong", "শুধু কিছু ভুল থাকলে"),
        stops: [
          { at: "final-row", say: w("\"Final\" means nobody can change this score now.", "\"Final\" মানে এই স্কোর এখন কেউ বদলাতে পারবে না।"), press: openPerson },
          { at: "open-again", say: w("Only a Super Admin can do this. HR cannot.", "এটা শুধু Super Admin পারেন। HR পারে না।"), press: w("Press Open again", "Open again চাপুন") },
          {
            at: "again-window",
            say: w("The person can read your reason. The old score stays in the history.", "আপনার লেখা কারণ মানুষটি পড়তে পারবেন। পুরোনো স্কোর ইতিহাসে থাকবে।"),
            press: w("Write why, then press Open again", "কারণ লিখে Open again চাপুন"),
          },
        ],
      },
    ],
  },
  "kpi-team": {
    title: w("How Team KPI works", "Team KPI কীভাবে কাজ করে"),
    steps: [
      {
        id: "team",
        name: w("See your team", "টিমের অবস্থা দেখুন"),
        about: w("Who is doing well, who needs help", "কে ভালো করছেন, কার সাহায্য লাগবে"),
        stops: [
          {
            at: "team-table",
            say: w(
              "Only the people who report to you are here. HR sets the targets, so you cannot change them.",
              "এখানে শুধু আপনার টিমের মানুষ আছেন। টার্গেট ঠিক করে HR, তাই আপনি বদলাতে পারবেন না।"
            ),
          },
          {
            at: "month-table",
            say: w("This shows the marks at the end of each month. You can see who is slowing down.", "এখানে প্রতি মাসের শেষের মার্কস দেখা যায়। কে পিছিয়ে পড়ছেন বোঝা যায়।"),
          },
        ],
      },
      {
        id: "open",
        name: w("Open one person", "একজনকে খুলে দেখুন"),
        about: w("See every KPI and its result", "প্রতিটা KPI আর ফলাফল দেখুন"),
        stops: [
          { at: "team-row", say: w("You can open the scorecard of each person.", "প্রত্যেকের স্কোরকার্ড খুলে দেখা যায়।"), press: openPerson },
          {
            at: "kpi-table",
            say: w(
              "You see every KPI here. Press an underlined number to see the records behind it. \"Hidden\" means you have no Sales access.",
              "এখানে সব KPI দেখা যায়। দাগ দেওয়া সংখ্যায় চাপলে পেছনের রেকর্ড দেখবেন। \"Hidden\" মানে আপনার Sales দেখার অনুমতি নেই।"
            ),
          },
        ],
      },
    ],
  },
} satisfies Record<string, Guide>

export type GuideId = keyof typeof GUIDES
export const guideOf = (id: GuideId): Guide => GUIDES[id]
export const isGuide = (id: string): id is GuideId => Object.hasOwn(GUIDES, id)
