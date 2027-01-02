import type { Stop, Words } from "./run"

/**
 * One short look at each ordinary page: what it is for, and where the important parts are.
 * It only explains. Nobody has to press or save anything to finish it.
 *
 * `paths` say who reads it, because each role has its own address. `*` stands for an id.
 * `at` is `title`, `stats`, `table`, `tabs`, `section` (the first one), `button:<words on it>`,
 * `label:<its label>` or `panel:<title of the box>`. A place that is not on the page now is left out.
 * A new page needs an entry here and its id in `server/src/modules/guide/guide.steps.ts`.
 */
export interface PageGuide {
  paths: readonly string[]
  name: Words
  about: Words
  stops: readonly Stop[]
}

type Line = [at: string, en: string, bn: string]
const page = (paths: string[], name: [string, string], about: [string, string], ...lines: Line[]): PageGuide => ({
  paths,
  name: { en: name[0], bn: name[1] },
  about: { en: about[0], bn: about[1] },
  stops: lines.map(([at, en, bn]) => ({ at, say: { en, bn } })),
})
const of = (roles: string, path: string) => roles.split(" ").map((role) => `/${role}${path}`)

const STAFF = "employee manager"
const HR = "hr admin"
const MONEY = "admin finance"

const people = {
  "attendance-me": page(
    of(STAFF, "/attendance"),
    ["Attendance", "হাজিরা"],
    ["Check in, check out and fix a day", "চেক ইন, চেক আউট আর ভুল দিন ঠিক করা"],
    ["title", "Your own days are here. Use the arrows on the right to see another month.", "এখানে আপনার নিজের দিনগুলো আছে। অন্য মাস দেখতে ডান পাশের তীর চাপুন।"],
    ["button:Check in", "Press Check in when you start work.", "কাজ শুরু করলে Check in চাপুন।"],
    ["button:Check out", "Press Check out when you finish work.", "কাজ শেষ করলে Check out চাপুন।"],
    ["button:Fix this day", "Did you forget to check out? Fix the time of that day here. Your manager then checks it.", "চেক আউট করতে ভুলে গেছেন? সেই দিনের সময় এখানে ঠিক করুন। তারপর ম্যানেজার দেখবেন।"],
    ["label:Log view", "See your days as a list or as a calendar.", "দিনগুলো তালিকা বা ক্যালেন্ডার হিসেবে দেখুন।"]
  ),
  "attendance-approvals": page(
    of(`${HR} manager`, "/attendance/approvals"),
    ["Attendance approvals", "হাজিরা অনুমোদন"],
    ["Check the days your people worked", "মানুষ যেদিন কাজ করেছেন তা যাচাই করা"],
    ["title", "Every closed day waits here until somebody approves it.", "প্রতিটা শেষ হওয়া দিন কেউ অনুমোদন না করা পর্যন্ত এখানে থাকে।"],
    ["label:Queue shown", "Switch between days to review and days already decided.", "যেগুলো দেখা বাকি আর যেগুলো ঠিক হয়ে গেছে, এখান থেকে বদলে দেখুন।"],
    ["table", "Tick one or more days, then press Approve or Reject. A flag means look at that day more closely.", "এক বা একাধিক দিনে টিক দিন, তারপর Approve বা Reject চাপুন। চিহ্ন থাকলে দিনটা ভালো করে দেখুন।"]
  ),
  "attendance-today": page(
    of(HR, "/attendance"),
    ["Team today", "আজকের টিম"],
    ["See who is in the office now", "এখন কে অফিসে আছেন"],
    ["title", "This page shows today. It gets new numbers every minute.", "এই পেজে আজকের অবস্থা দেখা যায়। প্রতি মিনিটে সংখ্যা নতুন হয়।"],
    ["stats", "\"Not in yet\" is not absent. The day is still going on.", "\"Not in yet\" মানে অনুপস্থিত নয়। দিন এখনো শেষ হয়নি।"],
    ["label:Filter by status", "Show only one group, for example people who are late.", "শুধু একটা দল দেখুন, যেমন যারা দেরি করেছেন।"],
    ["table", "One line for each person, with check in and check out times.", "প্রতি জনের জন্য একটা লাইন, সাথে চেক ইন আর চেক আউটের সময়।"]
  ),
  "attendance-monthly": page(
    [...of(HR, "/attendance/monthly"), "/finance/attendance"],
    ["Monthly summary", "মাসের হিসাব"],
    ["Each person's days for one month", "এক মাসে কার কত দিন"],
    ["title", "Payroll uses these numbers. Check them before a payroll run.", "বেতনের হিসাব এই সংখ্যা থেকে হয়। বেতন চালানোর আগে মিলিয়ে নিন।"],
    ["label:Month shown", "Choose the month here.", "এখানে মাস বেছে নিন।"],
    ["table", "Look for people with days still waiting for approval.", "কার দিন এখনো অনুমোদনের অপেক্ষায় আছে তা দেখুন।"]
  ),
  "attendance-holidays": page(
    of(HR, "/attendance/holidays"),
    ["Holidays", "ছুটির দিন"],
    ["The days the office is closed", "যেসব দিন অফিস বন্ধ"],
    ["title", "Nobody is marked absent on these days.", "এই দিনগুলোতে কাউকে অনুপস্থিত ধরা হয় না।"],
    ["button:Add holiday", "Press Add holiday to add one day.", "একটা দিন যোগ করতে Add holiday চাপুন।"],
    ["table", "Some dates follow the moon, so check this list every year.", "কিছু তারিখ চাঁদ দেখে ঠিক হয়, তাই প্রতি বছর তালিকাটা মিলিয়ে নিন।"]
  ),
  "attendance-reports": page(
    of("hr admin finance", "/attendance/reports"),
    ["Attendance reports", "হাজিরার রিপোর্ট"],
    ["Download attendance for any dates", "যেকোনো তারিখের হাজিরা ডাউনলোড"],
    ["title", "Make an attendance file for any dates.", "যেকোনো তারিখের হাজিরার ফাইল বানান।"],
    ["button:This month", "Choose the dates first. You can also choose your own range.", "আগে তারিখ বেছে নিন। নিজের মতো তারিখও দেওয়া যায়।"],
    ["button:Download PDF", "Use the PDF to print or send. Use CSV for a spreadsheet.", "প্রিন্ট করতে বা পাঠাতে PDF নিন। স্প্রেডশিটের জন্য CSV নিন।"]
  ),
  "leave-me": page(
    of(STAFF, "/leave"),
    ["Leave", "ছুটি"],
    ["See your days left and ask for leave", "কত দিন বাকি দেখা আর ছুটি চাওয়া"],
    ["title", "Your own leave is here.", "আপনার নিজের ছুটি এখানে।"],
    ["stats", "These boxes show how many days you have left.", "এই বক্সগুলোতে দেখা যায় আপনার কত দিন ছুটি বাকি।"],
    ["button:Request leave", "Press Request leave. Choose the type and the dates, then press Submit request.", "Request leave চাপুন। ধরন আর তারিখ বেছে Submit request চাপুন।"],
    ["table", "Your requests are here. HR decides, and the answer shows under Status.", "আপনার আবেদনগুলো এখানে। HR সিদ্ধান্ত নেয়, আর উত্তর Status-এ দেখা যায়।"]
  ),
  "leave-team": page(
    ["/manager/leave/team"],
    ["My team's leave", "টিমের ছুটি"],
    ["Who is away, and who asked for leave", "কে ছুটিতে আছেন, কে ছুটি চেয়েছেন"],
    ["title", "You can see your team's leave here. HR decides the requests.", "এখানে টিমের ছুটি দেখা যায়। সিদ্ধান্ত নেয় HR।"],
    ["panel:My team", "See who is working and who is on leave today.", "আজ কে কাজে আছেন আর কে ছুটিতে, এখানে দেখুন।"],
    ["panel:Team requests", "Every request from your team, with its status.", "টিমের সব আবেদন আর তার অবস্থা।"]
  ),
  "leave-decide": page(
    of(HR, "/leave"),
    ["Leave requests", "ছুটির আবেদন"],
    ["Approve or reject leave", "ছুটি অনুমোদন বা বাতিল করা"],
    ["title", "Leave requests from everyone come here.", "সবার ছুটির আবেদন এখানে আসে।"],
    ["stats", "Pending is the number of requests that wait for you.", "Pending মানে কতগুলো আবেদন আপনার অপেক্ষায় আছে।"],
    ["table", "Open a request to approve or reject it. If you reject, write why.", "আবেদন খুলে অনুমোদন বা বাতিল করুন। বাতিল করলে কারণ লিখুন।"]
  ),
  "leave-read": page(
    ["/finance/leave"],
    ["Leave requests", "ছুটির আবেদন"],
    ["See who is on leave", "কে ছুটিতে আছেন দেখা"],
    ["title", "You can read leave here. HR approves or rejects it.", "এখানে শুধু দেখা যায়। অনুমোদন বা বাতিল করে HR।"],
    ["stats", "A quick count of waiting and approved leave.", "কত ছুটি অপেক্ষায় আর কত অনুমোদিত, এক নজরে।"],
    ["table", "Each line is one request, with its dates and status.", "প্রতিটা লাইন একটা আবেদন, সাথে তারিখ আর অবস্থা।"]
  ),
  employees: page(
    of(HR, "/employees"),
    ["Employees", "কর্মী"],
    ["Everyone who works here", "এখানে যারা কাজ করেন"],
    ["title", "Every person in the company is here.", "কোম্পানির সবাই এখানে আছেন।"],
    ["stats", "Look at \"No salary structure\". Nobody can be paid without one.", "\"No salary structure\" দেখুন। এটা না থাকলে বেতন দেওয়া যায় না।"],
    ["button:Add employee", "Press Add employee for a new person. The app makes their account and a first password.", "নতুন মানুষের জন্য Add employee চাপুন। অ্যাপ তার অ্যাকাউন্ট আর প্রথম পাসওয়ার্ড বানায়।"],
    ["table", "Open a person to see or change their details.", "কারো তথ্য দেখতে বা বদলাতে তাকে খুলুন।"]
  ),
  "employees-read": page(
    ["/finance/employees"],
    ["Employees", "কর্মী"],
    ["Everyone who works here", "এখানে যারা কাজ করেন"],
    ["title", "You can read this list. HR changes it.", "এই তালিকা আপনি দেখতে পারেন। বদলায় HR।"],
    ["stats", "Look at \"No salary structure\". Nobody can be paid without one.", "\"No salary structure\" দেখুন। এটা না থাকলে বেতন দেওয়া যায় না।"],
    ["table", "Open a person to see their details.", "কারো তথ্য দেখতে তাকে খুলুন।"]
  ),
  employee: page(
    of("hr admin finance manager", "/employees/*").filter((path) => !path.startsWith("/manager")).concat("/manager/team/*"),
    ["One person", "একজন কর্মী"],
    ["Everything about one person", "একজনের সব তথ্য"],
    ["title", "This is one person's record. You see only the parts your role may read.", "এটা একজনের রেকর্ড। আপনার রোল যতটুকু দেখতে পারে, শুধু ততটুকু দেখবেন।"],
    ["panel:Employment", "Their job, shift and manager are here.", "তার কাজ, শিফট আর ম্যানেজার এখানে।"],
    ["panel:Payroll", "The salary structure is what payroll pays from.", "বেতন হিসাব হয় এই salary structure থেকে।"],
    ["button:Record exit", "Use this when the person leaves the company.", "মানুষটি কোম্পানি ছাড়লে এটা ব্যবহার করুন।"]
  ),
  team: page(
    ["/manager/team"],
    ["My team", "আমার টিম"],
    ["The people who report to you", "যারা আপনার কাছে রিপোর্ট করেন"],
    ["title", "Only people who report to you are here. HR decides who that is.", "শুধু আপনার টিমের মানুষ এখানে আছেন। কে থাকবেন তা HR ঠিক করে।"],
    ["button:View profile", "Open one person to see their details.", "একজনের তথ্য দেখতে খুলুন।"]
  ),
  directory: page(
    ["/employee/directory"],
    ["Directory", "সহকর্মীদের তালিকা"],
    ["Find a person you work with", "সহকর্মীকে খুঁজে বের করা"],
    ["title", "Find a phone number or an email of a person here.", "এখানে সহকর্মীর ফোন বা ইমেইল খুঁজে পাবেন।"],
    ["label:Search the directory", "Type a name, a job or a department.", "নাম, পদ বা বিভাগ লিখুন।"]
  ),
  profile: page(
    of(STAFF, "/profile"),
    ["My Profile", "আমার প্রোফাইল"],
    ["Keep your own details right", "নিজের তথ্য ঠিক রাখা"],
    ["title", "Your own record is here. Read it once and check that it is right.", "আপনার নিজের রেকর্ড এখানে। একবার পড়ে দেখুন সব ঠিক আছে কি না।"],
    ["button:Change password", "Change your first password as soon as you can.", "প্রথম পাসওয়ার্ডটা যত তাড়াতাড়ি পারেন বদলে নিন।"],
    ["button:Edit my details", "Press Edit my details to change your phone or address.", "ফোন বা ঠিকানা বদলাতে Edit my details চাপুন।"],
    ["panel:Employment", "HR keeps these details. If something is wrong, tell HR.", "এই তথ্য HR রাখে। কিছু ভুল থাকলে HR-কে জানান।"]
  ),
  account: page(
    of("hr admin finance", "/profile"),
    ["My Profile", "আমার প্রোফাইল"],
    ["Your account and password", "আপনার অ্যাকাউন্ট আর পাসওয়ার্ড"],
    ["title", "Your own account is here.", "আপনার নিজের অ্যাকাউন্ট এখানে।"],
    ["panel:Security", "Change your password or email here. You can also sign out everywhere.", "এখানে পাসওয়ার্ড বা ইমেইল বদলান। সব জায়গা থেকে সাইন আউটও করা যায়।"],
    ["table", "The work you did in the app, newest first.", "অ্যাপে আপনি যা করেছেন, নতুনটা আগে।"]
  ),
  announcements: page(
    of("hr admin finance manager", "/announcements"),
    ["Announcements", "নোটিশ"],
    ["Write news for the company or your team", "কোম্পানি বা টিমের জন্য খবর লেখা"],
    ["title", "Read company news here, or write your own.", "এখানে কোম্পানির খবর পড়ুন, বা নিজে লিখুন।"],
    ["button:New announcement", "Press New announcement. You can publish now, choose a later time, or save a draft.", "New announcement চাপুন। এখনই দিতে পারেন, পরের সময় ঠিক করতে পারেন, বা draft রাখতে পারেন।"],
    ["button:New announcement", "Choose Important for news nobody should miss. It opens in front of people, and it goes to their email.", "যে খবর কারও বাদ পড়া চলবে না, তাতে Important দিন। তখন সেটা সবার সামনে খুলবে, আর ইমেইলেও যাবে।"],
    ["stats", "Drafts are only saved. Nobody else can see them yet.", "Draft শুধু সেভ করা থাকে। অন্য কেউ এখনো দেখতে পায় না।"]
  ),
  "announcements-read": page(
    ["/employee/announcements"],
    ["Announcements", "নোটিশ"],
    ["News from the company and your team", "কোম্পানি আর টিমের খবর"],
    ["title", "Company and team news is here. Look at it often.", "কোম্পানি আর টিমের খবর এখানে। মাঝে মাঝে দেখুন।"],
    ["stats", "This month shows how many are new this month.", "This month মানে এই মাসে কতগুলো নতুন এসেছে।"]
  ),
  notifications: page(
    of("employee manager hr admin finance", "/notifications"),
    ["Notifications", "নোটিফিকেশন"],
    ["Everything the bell told you", "বেলে যা যা এসেছে"],
    ["title", "Everything from the bell is kept here.", "বেলে আসা সবকিছু এখানে থাকে।"],
    ["tabs", "Important is work that needs you. Announcements is company news. All shows everything.", "Important মানে যে কাজে আপনাকে দরকার। Announcements-এ কোম্পানির খবর। All-এ সব দেখা যায়।"],
    ["button:Mark all as read", "Press Mark all as read to clear the count on the bell.", "বেলের সংখ্যা মুছতে Mark all as read চাপুন।"]
  ),
} satisfies Record<string, PageGuide>

const money = {
  "payslips-me": page(
    of(STAFF, "/payroll"),
    ["My payslips", "আমার পে-স্লিপ"],
    ["What you were paid each month", "কোন মাসে কত পেয়েছেন"],
    ["title", "Your payslips are here. Only you and the payroll team can see them.", "আপনার পে-স্লিপ এখানে। শুধু আপনি আর বেতনের দায়িত্বে যারা, তারাই দেখতে পারেন।"],
    ["button:View", "Press View to see every earning and deduction.", "কী যোগ আর কী কাটা হয়েছে দেখতে View চাপুন।"],
    ["button:PDF", "Press PDF to save a copy.", "কপি রাখতে PDF চাপুন।"]
  ),
  "payroll-runs": page(
    of(MONEY, "/payroll"),
    ["Payroll runs", "বেতন চালানো"],
    ["Pay everyone for one month", "এক মাসের বেতন দেওয়া"],
    ["title", "One run pays one month. Finance prepares it and a Super Admin approves it.", "একটা run মানে এক মাসের বেতন। Finance তৈরি করে, Super Admin অনুমোদন দেন।"],
    ["button:Open a run", "Start the month here. Nothing is paid until the run is approved.", "এখান থেকে মাস শুরু করুন। অনুমোদন না হওয়া পর্যন্ত কিছু দেওয়া হয় না।"],
    ["table", "Press Open to see the payslips of a run and its next step.", "একটা run-এর পে-স্লিপ আর পরের ধাপ দেখতে Open চাপুন।"]
  ),
  "payroll-read": page(
    ["/hr/payroll"],
    ["Payroll runs", "বেতন চালানো"],
    ["See each month's payroll", "প্রতি মাসের বেতন দেখা"],
    ["title", "You can read payroll here. Finance runs it and a Super Admin approves it.", "এখানে শুধু দেখা যায়। বেতন চালায় Finance, অনুমোদন দেন Super Admin।"],
    ["table", "Press Open to see the payslips of one month.", "এক মাসের পে-স্লিপ দেখতে Open চাপুন।"]
  ),
  "payroll-adjust": page(
    of(HR, "/payroll/adjustments"),
    ["Adjustments", "বাড়তি বা কাটা টাকা"],
    ["Extra pay or a deduction for one month", "এক মাসের জন্য টাকা যোগ বা কাটা"],
    ["title", "Add extra pay or a deduction here, before the payroll run.", "বেতন চালানোর আগে এখানে টাকা যোগ করুন বা কাটুন।"],
    ["button:Add adjustment", "Press Add adjustment. Choose the person and write the amount.", "Add adjustment চাপুন। মানুষ বেছে টাকার অঙ্ক লিখুন।"],
    ["table", "Each line changes the pay of one person for one month only.", "প্রতিটা লাইন শুধু একজনের এক মাসের বেতন বদলায়।"]
  ),
  "payroll-adjust-read": page(
    ["/finance/payroll/adjustments"],
    ["Adjustments", "বাড়তি বা কাটা টাকা"],
    ["Extra pay and deductions for one month", "এক মাসের যোগ আর কাটা"],
    ["title", "Look here before you process a run. HR adds these lines.", "বেতন হিসাবের আগে এখানে দেখুন। লাইনগুলো যোগ করে HR।"],
    ["table", "Each line changes the pay of one person for one month only.", "প্রতিটা লাইন শুধু একজনের এক মাসের বেতন বদলায়।"]
  ),
  "salary-structures": page(
    of(MONEY, "/salary-structures"),
    ["Salary structures", "বেতন কাঠামো"],
    ["What makes up a salary", "বেতন কী কী দিয়ে তৈরি"],
    ["title", "Every payslip is counted from one of these.", "প্রতিটা পে-স্লিপ এগুলোর একটা থেকে হিসাব হয়।"],
    ["button:New structure", "Press New structure to make a new salary level.", "নতুন বেতনের ধাপ বানাতে New structure চাপুন।"],
    ["button:Edit", "A change here changes the next payslips of everyone who uses it.", "এখানে বদলালে যারা এটা ব্যবহার করেন, সবার পরের পে-স্লিপ বদলাবে।"]
  ),
  "expenses-me": page(
    of(STAFF, "/expenses"),
    ["Expenses", "খরচ"],
    ["Get back money you spent for work", "কাজের জন্য খরচ করা টাকা ফেরত পাওয়া"],
    ["title", "Did you pay for something for work? Ask for the money here.", "কাজের জন্য নিজের টাকা খরচ করেছেন? এখানে ফেরত চান।"],
    ["button:Claim an expense", "Press Claim an expense. Write the amount, add the receipt, then press Submit claim.", "Claim an expense চাপুন। টাকার অঙ্ক লিখে রসিদ দিন, তারপর Submit claim চাপুন।"],
    ["panel:My claims", "Follow each claim here, from Pending to Paid back.", "প্রতিটা দাবির অবস্থা এখানে দেখুন, Pending থেকে Paid back পর্যন্ত।"]
  ),
  "expenses-download": page(
    of(STAFF, "/expenses/download"),
    ["Download my expenses", "আমার খরচ ডাউনলোড"],
    ["A file of your own claims", "নিজের দাবিগুলোর ফাইল"],
    ["title", "Make a file of your own claims.", "নিজের দাবিগুলোর একটা ফাইল বানান।"],
    ["button:This month", "Choose the dates first.", "আগে তারিখ বেছে নিন।"],
    ["button:Download PDF", "The PDF shows every detail. CSV opens in a spreadsheet.", "PDF-এ সব খুঁটিনাটি থাকে। CSV স্প্রেডশিটে খোলে।"]
  ),
  "expenses-review": page(
    of(MONEY, "/expenses"),
    ["Employee expenses", "কর্মীদের খরচ"],
    ["Approve or reject claims", "দাবি অনুমোদন বা বাতিল করা"],
    ["title", "Claims from staff come here.", "কর্মীদের দাবি এখানে আসে।"],
    ["stats", "See what waits, what is approved, and what is paid back.", "কী অপেক্ষায়, কী অনুমোদিত আর কী ফেরত দেওয়া হয়েছে দেখুন।"],
    ["panel:Review queue", "Look at the receipt first. Then approve the claim, or reject it and write why.", "আগে রসিদ দেখুন। তারপর দাবি অনুমোদন করুন, বা কারণ লিখে বাতিল করুন।"]
  ),
  "expenses-read": page(
    ["/hr/expenses"],
    ["Employee expenses", "কর্মীদের খরচ"],
    ["See the claims of staff", "কর্মীদের দাবি দেখা"],
    ["title", "You can read claims here. Finance approves them.", "এখানে শুধু দেখা যায়। অনুমোদন করে Finance।"],
    ["stats", "See what waits, what is approved, and what is paid back.", "কী অপেক্ষায়, কী অনুমোদিত আর কী ফেরত দেওয়া হয়েছে দেখুন।"],
    ["panel:Review queue", "Each line is one claim, with its amount and status.", "প্রতিটা লাইন একটা দাবি, সাথে টাকার অঙ্ক আর অবস্থা।"]
  ),
  "expenses-owed": page(
    of(MONEY, "/expenses/to-pay-back"),
    ["To pay back", "যে টাকা ফেরত দিতে হবে"],
    ["Approved claims that are not paid yet", "অনুমোদিত কিন্তু এখনো দেওয়া হয়নি"],
    ["title", "The company still owes this money to staff.", "কোম্পানি এই টাকা এখনো কর্মীদের দেয়নি।"],
    ["table", "Waiting shows how long each person has waited.", "Waiting-এ দেখা যায় কে কত দিন ধরে অপেক্ষা করছেন।"]
  ),
  "expenses-report": page(
    of("hr admin finance", "/expenses/reports"),
    ["Expense reports", "খরচের রিপোর্ট"],
    ["Download claims for any dates", "যেকোনো তারিখের দাবি ডাউনলোড"],
    ["title", "Make a file of claims, for one person or for everyone.", "একজনের বা সবার দাবির ফাইল বানান।"],
    ["button:This month", "Choose the dates first. Then choose a person if you need only one.", "আগে তারিখ বেছে নিন। শুধু একজনের দরকার হলে তাকে বেছে নিন।"],
    ["button:Download PDF", "Use the PDF to print or send. CSV opens in a spreadsheet.", "প্রিন্ট করতে বা পাঠাতে PDF নিন। CSV স্প্রেডশিটে খোলে।"]
  ),
  settlements: page(
    of(MONEY, "/settlements"),
    ["Settlements", "শেষ হিসাব"],
    ["The last payment for a person who leaves", "যিনি চলে যাচ্ছেন তার শেষ টাকা"],
    ["title", "Finance counts the last payment, and a Super Admin approves it.", "শেষ টাকা হিসাব করে Finance, অনুমোদন দেন Super Admin।"],
    ["button:Calculate", "Press Calculate to count what the person must get.", "মানুষটি কত পাবেন হিসাব করতে Calculate চাপুন।"],
    ["table", "Press Open to see each part of the amount and the next step.", "টাকার প্রতিটা অংশ আর পরের ধাপ দেখতে Open চাপুন।"]
  ),
  "settlements-read": page(
    ["/hr/settlements"],
    ["Settlements", "শেষ হিসাব"],
    ["The last payment for a person who leaves", "যিনি চলে যাচ্ছেন তার শেষ টাকা"],
    ["title", "You can read settlements here. Record the exit on the person's page first.", "এখানে শুধু দেখা যায়। আগে মানুষটির পেজে exit লিখুন।"],
    ["table", "Each line is one person and the final amount.", "প্রতিটা লাইনে একজন আর তার শেষ টাকা।"]
  ),
  costs: page(
    of(MONEY, "/costs"),
    ["Bills", "বিল"],
    ["What the company pays, like rent", "কোম্পানি যা খরচ করে, যেমন ভাড়া"],
    ["title", "The company's own costs are here. Staff claims are on another page.", "কোম্পানির নিজের খরচ এখানে। কর্মীদের দাবি অন্য পেজে।"],
    ["label:Month shown", "Choose the month here.", "এখানে মাস বেছে নিন।"],
    ["button:Record a bill", "Press Record a bill when a new bill comes.", "নতুন বিল এলে Record a bill চাপুন।"],
    ["stats", "See what is paid and what is still to pay this month.", "এই মাসে কী দেওয়া হয়েছে আর কী বাকি দেখুন।"],
    ["button:Mark paid", "Press Mark paid after the money has gone out.", "টাকা দেওয়ার পর Mark paid চাপুন।"]
  ),
  "costs-read": page(
    ["/hr/costs"],
    ["Bills", "বিল"],
    ["What the company pays, like rent", "কোম্পানি যা খরচ করে, যেমন ভাড়া"],
    ["title", "You can read the company's costs here. Finance changes them.", "কোম্পানির খরচ এখানে দেখা যায়। বদলায় Finance।"],
    ["label:Month shown", "Choose the month here.", "এখানে মাস বেছে নিন।"],
    ["stats", "See what is paid and what is still to pay this month.", "এই মাসে কী দেওয়া হয়েছে আর কী বাকি দেখুন।"]
  ),
  "costs-fixed": page(
    of("hr admin finance", "/costs/fixed"),
    ["Fixed costs", "নিয়মিত খরচ"],
    ["Costs that come back every month", "যে খরচ প্রতি মাসে আসে"],
    ["title", "Rent and other monthly costs are here. The app expects a bill for each one.", "ভাড়ার মতো মাসিক খরচ এখানে। প্রতিটার জন্য অ্যাপ একটা বিল আশা করে।"],
    ["button:New commitment", "Press New commitment to add a cost that comes back.", "বারবার আসে এমন খরচ যোগ করতে New commitment চাপুন।"],
    ["table", "Due day is the day of the month when the bill comes.", "Due day মানে মাসের কোন তারিখে বিল আসে।"]
  ),
  "costs-import": page(
    of(MONEY, "/costs/import"),
    ["Import bills", "একসাথে অনেক বিল"],
    ["Add many bills from a file", "ফাইল থেকে অনেক বিল যোগ করা"],
    ["title", "Add many bills at one time from an Excel or CSV file.", "Excel বা CSV ফাইল থেকে একবারে অনেক বিল যোগ করুন।"],
    ["button:Choose file", "Press Choose file. The app checks every line first. Nothing is saved until you agree.", "Choose file চাপুন। অ্যাপ আগে প্রতিটা লাইন যাচাই করে। আপনি না বলা পর্যন্ত কিছু সেভ হয় না।"]
  ),
  "assets-value": page(
    ["/finance/assets/value"],
    ["Asset value", "সম্পদের দাম"],
    ["What the equipment is worth now", "জিনিসগুলোর এখনকার দাম"],
    ["title", "Book value is the cost, less the depreciation already counted.", "Book value মানে কেনা দাম থেকে এ পর্যন্ত কমা দাম বাদ।"],
    ["stats", "The totals are here, one for each currency.", "প্রতিটা মুদ্রার মোট এখানে।"],
    ["table", "Each line is one asset with its cost and value now.", "প্রতিটা লাইনে একটা জিনিস, তার কেনা দাম আর এখনকার দাম।"]
  ),
  depreciation: page(
    ["/finance/depreciation"],
    ["Depreciation", "দাম কমার হিসাব"],
    ["Count how much value was lost each month", "প্রতি মাসে কত দাম কমল তার হিসাব"],
    ["title", "Equipment loses value every month. One run counts one month.", "জিনিসের দাম প্রতি মাসে কমে। একটা run-এ এক মাসের হিসাব হয়।"],
    ["button:Draft a run", "Make a draft first. Nothing goes to the ledger yet.", "আগে draft বানান। এতে খাতায় এখনো কিছু যায় না।"],
    ["table", "Press Open to check a run. Then you can post it to the ledger.", "একটা run দেখতে Open চাপুন। তারপর খাতায় পাঠাতে পারবেন।"]
  ),
  "depreciation-run": page(
    ["/finance/depreciation/*"],
    ["One depreciation run", "এক মাসের দাম কমার হিসাব"],
    ["Check one month, then post it", "এক মাস মিলিয়ে খাতায় পাঠানো"],
    ["title", "This is the run of one month.", "এটা এক মাসের run।"],
    ["stats", "Check the totals first.", "আগে মোটগুলো মিলিয়ে নিন।"],
    ["button:Post this run", "Press Post this run when the numbers are right. It then goes to the ledger.", "সংখ্যা ঠিক থাকলে Post this run চাপুন। তখন এটা খাতায় যাবে।"]
  ),
} satisfies Record<string, PageGuide>

const assets = {
  "assets-request": page(
    ["/employee/assets"],
    ["My asset requests", "জিনিস চাওয়া"],
    ["Ask for a laptop or other equipment", "ল্যাপটপ বা অন্য জিনিস চাওয়া"],
    ["title", "Ask for equipment you need for work here.", "কাজের জন্য যে জিনিস দরকার, এখানে চান।"],
    ["button:Request an asset", "Press Request an asset. Say what you need and why, then press Submit request.", "Request an asset চাপুন। কী লাগবে আর কেন লিখে Submit request চাপুন।"],
    ["table", "The answer to each request shows here.", "প্রতিটা আবেদনের উত্তর এখানে দেখা যায়।"]
  ),
  "assets-holding": page(
    ["/employee/assets/holding"],
    ["What I'm holding", "আমার কাছে যা আছে"],
    ["Company equipment you have now", "কোম্পানির যে জিনিস এখন আপনার কাছে"],
    ["title", "Company equipment in your hands is listed here.", "আপনার কাছে থাকা কোম্পানির জিনিস এখানে লেখা থাকে।"],
    ["button:Confirm I have it", "When you get something, press Confirm I have it.", "কিছু হাতে পেলে Confirm I have it চাপুন।"],
    ["table", "Condition out says how it was when you got it.", "Condition out মানে জিনিসটা পাওয়ার সময় কেমন ছিল।"]
  ),
  "assets-owed": page(
    ["/employee/assets/recoveries"],
    ["Money for an asset", "জিনিসের জন্য টাকা"],
    ["When something was lost or broken", "কিছু হারালে বা নষ্ট হলে"],
    ["title", "If the company asks money for a lost or broken asset, it shows here.", "হারানো বা নষ্ট জিনিসের জন্য কোম্পানি টাকা চাইলে তা এখানে দেখা যায়।"],
    ["table", "Each line shows the amount and the reason.", "প্রতিটা লাইনে টাকার অঙ্ক আর কারণ আছে।"]
  ),
  "assets-manager": page(
    ["/manager/assets"],
    ["My assets", "আমার জিনিস"],
    ["What you have, and what you asked for", "আপনার কাছে যা আছে আর যা চেয়েছেন"],
    ["title", "Your own equipment and requests are here.", "আপনার নিজের জিনিস আর আবেদন এখানে।"],
    ["button:Request an asset", "Press Request an asset. Say what you need and why, then press Submit request.", "Request an asset চাপুন। কী লাগবে আর কেন লিখে Submit request চাপুন।"],
    ["button:Confirm I have it", "When you get something, press Confirm I have it.", "কিছু হাতে পেলে Confirm I have it চাপুন।"]
  ),
  "assets-team": page(
    ["/manager/assets/team"],
    ["My team's assets", "টিমের জিনিস"],
    ["Who has which equipment", "কার কাছে কোন জিনিস"],
    ["title", "Equipment held by the people who report to you.", "আপনার টিমের মানুষদের কাছে থাকা জিনিস।"],
    ["table", "Check this list before a person leaves your team.", "কেউ টিম ছাড়ার আগে এই তালিকা মিলিয়ে নিন।"]
  ),
  "assets-approvals": page(
    ["/manager/assets/approvals"],
    ["Team asset requests", "টিমের আবেদন"],
    ["What your team asked for", "টিম কী চেয়েছে"],
    ["title", "Equipment requests from your team are here.", "আপনার টিমের জিনিস চাওয়ার আবেদন এখানে।"],
    ["table", "Each line shows the person, the reason and the status.", "প্রতিটা লাইনে মানুষ, কারণ আর অবস্থা দেখা যায়।"]
  ),
  "assets-list": page(
    of(HR, "/assets"),
    ["Asset list", "জিনিসের তালিকা"],
    ["All company equipment", "কোম্পানির সব জিনিস"],
    ["title", "Every laptop, phone and other asset is here.", "প্রতিটা ল্যাপটপ, ফোন আর অন্য জিনিস এখানে।"],
    ["button:Add asset", "Press Add asset when the company buys something new.", "কোম্পানি নতুন কিছু কিনলে Add asset চাপুন।"],
    ["label:Filter by status", "Find what is free, in use or in repair.", "কোনটা খালি, ব্যবহারে বা মেরামতে আছে খুঁজুন।"],
    ["table", "Open an asset to give it to a person, take it back or send it to repair.", "কাউকে দিতে, ফেরত নিতে বা মেরামতে পাঠাতে জিনিসটা খুলুন।"]
  ),
  "assets-requests": page(
    of(HR, "/assets/requests"),
    ["Asset requests", "জিনিসের আবেদন"],
    ["What people asked for", "মানুষ কী চেয়েছে"],
    ["title", "Requests from staff are here. A Super Admin approves, then HR hands it over.", "কর্মীদের আবেদন এখানে। Super Admin অনুমোদন দেন, তারপর HR জিনিসটা দেয়।"],
    ["table", "Status shows the next step of each request.", "Status-এ প্রতিটা আবেদনের পরের ধাপ দেখা যায়।"],
    ["button:Hand over", "Press Hand over when you give the asset to the person.", "মানুষটিকে জিনিস দিলে Hand over চাপুন।"]
  ),
  "assets-repairs": page(
    of(HR, "/assets/repairs"),
    ["Open repairs", "মেরামতে আছে"],
    ["Assets that are away for repair", "যেগুলো মেরামতে গেছে"],
    ["title", "Assets at a repair shop are here.", "মেরামতে পাঠানো জিনিস এখানে।"],
    ["button:Book back in", "Press Book back in when the asset comes back.", "জিনিস ফেরত এলে Book back in চাপুন।"],
    ["table", "Expected back shows which ones are late.", "Expected back দেখে বোঝা যায় কোনটা দেরি হচ্ছে।"]
  ),
  "assets-unacknowledged": page(
    of(HR, "/assets/unacknowledged"),
    ["Unacknowledged", "এখনো নিশ্চিত করেনি"],
    ["Given, but not confirmed by the person", "দেওয়া হয়েছে, কিন্তু মানুষটি নিশ্চিত করেননি"],
    ["title", "These people did not confirm yet that they have the asset.", "এই মানুষগুলো এখনো নিশ্চিত করেননি যে জিনিসটা পেয়েছেন।"],
    ["table", "Ask them to press Confirm I have it on their own page.", "তাদের বলুন নিজের পেজে Confirm I have it চাপতে।"]
  ),
  "assets-recoveries": page(
    of(HR, "/assets/recoveries"),
    ["Recoveries", "টাকা ফেরত চাওয়া"],
    ["Money asked for a lost or broken asset", "হারানো বা নষ্ট জিনিসের টাকা"],
    ["title", "Money that staff must pay for a lost or broken asset.", "হারানো বা নষ্ট জিনিসের জন্য কর্মীকে যে টাকা দিতে হবে।"],
    ["button:Raise a recovery", "Press Raise a recovery to ask for money.", "টাকা চাইতে Raise a recovery চাপুন।"],
    ["button:Waive", "Press Waive to forgive it. You must write why.", "মাফ করতে Waive চাপুন। কারণ লিখতে হবে।"]
  ),
  "assets-import": page(
    of(HR, "/assets/import"),
    ["Import assets", "একসাথে অনেক জিনিস"],
    ["Add many assets from a file", "ফাইল থেকে অনেক জিনিস যোগ করা"],
    ["title", "Add many assets at one time from an Excel or CSV file.", "Excel বা CSV ফাইল থেকে একবারে অনেক জিনিস যোগ করুন।"],
    ["button:Choose file", "Press Choose file. The app checks every line first. Nothing is saved until you agree.", "Choose file চাপুন। অ্যাপ আগে প্রতিটা লাইন যাচাই করে। আপনি না বলা পর্যন্ত কিছু সেভ হয় না।"]
  ),
  "assets-finance": page(
    ["/finance/assets"],
    ["Assets", "সম্পদ"],
    ["Put equipment into the ledger", "জিনিসের হিসাব খাতায় তোলা"],
    ["title", "HR keeps this list. You do the money part.", "তালিকাটা রাখে HR। টাকার অংশ আপনি করেন।"],
    ["button:Capitalise", "Press Capitalise to put the asset into the ledger.", "জিনিসটা খাতায় তুলতে Capitalise চাপুন।"],
    ["table", "Each line is one asset. The last column has its next money step.", "প্রতিটা লাইন একটা জিনিস। শেষ ঘরে টাকার পরের ধাপ আছে।"]
  ),
} satisfies Record<string, PageGuide>

const control = {
  reports: page(
    [
      ...["", "/attendance", "/leave", "/payroll", "/expense"].flatMap((part) => of(HR, `/reports${part}`)),
      ...["", "/payroll", "/expense"].flatMap((part) => of("finance", `/reports${part}`)),
      "/manager/reports",
    ],
    ["Reports", "রিপোর্ট"],
    ["Download a file for any dates", "যেকোনো তারিখের ফাইল ডাউনলোড"],
    ["title", "Each report is one file you can keep or send.", "প্রতিটা রিপোর্ট একটা ফাইল, যা রাখা বা পাঠানো যায়।"],
    ["table", "Choose the dates or filters first. The rows here are what the file will have.", "আগে তারিখ বা ফিল্টার বেছে নিন। এখানে যা দেখছেন, ফাইলে তাই থাকবে।"],
    ["button:Download PDF", "Use the PDF to print. Use Excel or CSV to work with the numbers.", "প্রিন্টের জন্য PDF নিন। সংখ্যা নিয়ে কাজ করতে Excel বা CSV নিন।"]
  ),
  activity: page(
    of("hr admin finance manager", "/activity"),
    ["Activity", "কে কী করেছে"],
    ["What happened in the app", "অ্যাপে কী কী হয়েছে"],
    ["title", "The app writes down important actions here. Nobody can change this list.", "অ্যাপ জরুরি কাজগুলো এখানে লিখে রাখে। এই তালিকা কেউ বদলাতে পারে না।"],
    ["label:Filter by area", "Choose one part of the app, for example leave.", "অ্যাপের একটা অংশ বেছে নিন, যেমন ছুটি।"],
    ["table", "The newest action is at the top.", "সবচেয়ে নতুন কাজটা ওপরে থাকে।"]
  ),
  users: page(
    ["/admin/users"],
    ["Users", "ব্যবহারকারী"],
    ["Who can sign in, and as what", "কে ঢুকতে পারে, কোন রোলে"],
    ["title", "Every account that can sign in is here.", "যেসব অ্যাকাউন্ট দিয়ে ঢোকা যায়, সব এখানে।"],
    ["button:Create account", "Press Create account for HR, Finance or a Super Admin. Add staff on the Employees page.", "HR, Finance বা Super Admin-এর জন্য Create account চাপুন। কর্মী যোগ করুন Employees পেজে।"],
    ["table", "Change a role or turn off an account here.", "এখানে রোল বদলান বা অ্যাকাউন্ট বন্ধ করুন।"]
  ),
  emails: page(
    ["/admin/emails"],
    ["Emails", "ইমেইল"],
    ["Every email the app tried to send", "অ্যাপ যত ইমেইল পাঠাতে চেয়েছে"],
    ["title", "Did somebody not get an email? Look here first.", "কেউ ইমেইল পাননি? আগে এখানে দেখুন।"],
    ["button:Failures only", "Press Failures only to see emails that did not go.", "যে ইমেইল যায়নি তা দেখতে Failures only চাপুন।"],
    ["table", "Sent means the mail server took it. The person may not have read it.", "Sent মানে মেইল সার্ভার নিয়েছে। মানুষটি নাও পড়ে থাকতে পারেন।"]
  ),
  settings: page(
    of("hr admin finance", "/settings"),
    ["Settings", "সেটিংস"],
    ["Lists and rules the app uses", "অ্যাপ যে তালিকা আর নিয়ম মানে"],
    ["title", "Other pages use what you set here, so change it with care.", "এখানে যা ঠিক করবেন, অন্য পেজ তা ব্যবহার করে। তাই সাবধানে বদলান।"],
    ["tabs", "Each tab is one list. You see only the ones your role may change.", "প্রতিটা ট্যাব একটা তালিকা। আপনার রোল যা বদলাতে পারে, শুধু তা দেখবেন।"],
    ["table", "Use the buttons on a line to change it.", "একটা লাইন বদলাতে তার পাশের বাটন চাপুন।"]
  ),
} satisfies Record<string, PageGuide>

const acc = (path: string) => of(MONEY, `/accounting${path}`)
const LEDGER_LINES: Line[] = [
  ["label:From", "Choose the dates you want to see.", "যে তারিখগুলো দেখতে চান তা বেছে নিন।"],
]
const statement = (path: string, name: [string, string], about: [string, string], en: string, bn: string) =>
  page(of(MONEY, `/statements/${path}`), name, about, ["title", en, bn], ["button:Download PDF", "Press Download PDF to print or send it.", "প্রিন্ট করতে বা পাঠাতে Download PDF চাপুন।"])

const accounting = {
  "acc-accounts": page(
    acc("/accounts"),
    ["Chart of accounts", "অ্যাকাউন্টের তালিকা"],
    ["Every account the books use", "হিসাবের খাতার সব অ্যাকাউন্ট"],
    ["title", "Every amount in the books goes to one of these accounts.", "খাতার প্রতিটা টাকা এই অ্যাকাউন্টগুলোর একটায় যায়।"],
    ["button:New account", "Press New account to add one under a group.", "কোনো গ্রুপের নিচে যোগ করতে New account চাপুন।"],
    ["button:Expand all", "Press Expand all to see every account in its group.", "প্রতি গ্রুপের সব অ্যাকাউন্ট দেখতে Expand all চাপুন।"]
  ),
  "acc-customers": page(
    acc("/customers"),
    ["Customers", "কাস্টমার"],
    ["Companies we send invoices to", "যাদের আমরা ইনভয়েস দিই"],
    ["title", "The names here are the ones printed on an invoice.", "এখানকার নামই ইনভয়েসে ছাপা হয়।"],
    ["button:New customer", "Press New customer. Write the legal name exactly.", "New customer চাপুন। আইনি নামটা ঠিকঠাক লিখুন।"],
    ["table", "Payment days says how long they have to pay.", "Payment days মানে টাকা দিতে তারা কত দিন সময় পায়।"]
  ),
  "acc-suppliers": page(
    acc("/suppliers"),
    ["Suppliers", "সাপ্লায়ার"],
    ["Companies we buy from", "যাদের কাছ থেকে আমরা কিনি"],
    ["title", "Add a supplier here before you record their bill.", "সাপ্লায়ারের বিল লেখার আগে তাকে এখানে যোগ করুন।"],
    ["button:New supplier", "Press New supplier to add one.", "নতুন একজন যোগ করতে New supplier চাপুন।"],
    ["table", "\"Details missing\" means something still needs to be filled in.", "\"Details missing\" মানে কিছু তথ্য এখনো লেখা বাকি।"]
  ),
  "acc-periods": page(
    acc("/periods"),
    ["Years and periods", "বছর আর মাস"],
    ["Open and close the months of the books", "খাতার মাস খোলা আর বন্ধ করা"],
    ["title", "You need a financial year before anything can go into the books.", "খাতায় কিছু লেখার আগে একটা financial year লাগে।"],
    ["button:New financial year", "Press New financial year to start one.", "নতুন বছর শুরু করতে New financial year চাপুন।"],
    ["button:Close", "Press Close when a month is finished. Nothing new can go into it then.", "মাস শেষ হলে Close চাপুন। তখন সেই মাসে নতুন কিছু লেখা যায় না।"]
  ),
  "acc-opening": page(
    acc("/opening-balances"),
    ["Opening balances", "শুরুর হিসাব"],
    ["The numbers the books start with", "খাতা যে সংখ্যা দিয়ে শুরু হয়"],
    ["title", "Write what each account had on the first day.", "প্রথম দিনে কোন অ্যাকাউন্টে কত ছিল লিখুন।"],
    ["button:Save draft", "Press Save draft while you work. Debit and credit must be equal before the last step.", "কাজ চলার সময় Save draft চাপুন। শেষ ধাপের আগে debit আর credit সমান হতে হবে।"]
  ),
  "posting-rules": page(
    of(MONEY, "/posting-rules"),
    ["Posting rules", "খাতায় তোলার নিয়ম"],
    ["Which account the app uses by itself", "অ্যাপ নিজে কোন অ্যাকাউন্ট ব্যবহার করে"],
    ["title", "The app writes some entries by itself. These rules say which account it uses.", "অ্যাপ কিছু হিসাব নিজে লেখে। কোন অ্যাকাউন্টে লিখবে তা এই নিয়মে ঠিক হয়।"],
    ["section", "Change a rule only if you are sure. It changes new entries, not old ones.", "নিশ্চিত হলে তবেই নিয়ম বদলান। এতে নতুন হিসাব বদলায়, পুরোনো নয়।"]
  ),
  journals: page(
    acc("/journals"),
    ["Journals", "জার্নাল"],
    ["Every entry in the books", "খাতার প্রতিটা হিসাব"],
    ["title", "Every entry is here, also the ones that still wait.", "প্রতিটা হিসাব এখানে, যেগুলো অপেক্ষায় আছে সেগুলোও।"],
    ["button:New journal", "Press New journal to write an entry by hand.", "হাতে হিসাব লিখতে New journal চাপুন।"],
    ["label:From", "Find an entry by date, status, type or account.", "তারিখ, অবস্থা, ধরন বা অ্যাকাউন্ট দিয়ে খুঁজুন।"]
  ),
  "journal-write": page(
    acc("/journals/new"),
    ["New journal", "নতুন জার্নাল"],
    ["Write one entry by hand", "হাতে একটা হিসাব লেখা"],
    ["title", "Write why, then add the lines. Debit and credit must be equal.", "কারণ লিখুন, তারপর লাইন যোগ করুন। Debit আর credit সমান হতে হবে।"],
    ["button:Save draft", "Press Save draft to finish it later.", "পরে শেষ করতে Save draft চাপুন।"],
    ["button:Submit for approval", "Press Submit for approval when it is ready.", "তৈরি হলে Submit for approval চাপুন।"]
  ),
  journal: page(
    acc("/journals/*"),
    ["One journal", "একটা জার্নাল"],
    ["See one entry and where it stands", "একটা হিসাব আর তার অবস্থা"],
    ["title", "This is one entry, with its lines and status.", "এটা একটা হিসাব, সাথে তার লাইন আর অবস্থা।"],
    ["button:Submit for approval", "Press Submit for approval when it is ready.", "তৈরি হলে Submit for approval চাপুন।"]
  ),
  ledger: page(
    acc("/ledger"),
    ["General ledger", "জেনারেল লেজার"],
    ["Everything that moved in one account", "এক অ্যাকাউন্টে যা যা হয়েছে"],
    ["title", "Choose one account to see everything that moved in it.", "একটা অ্যাকাউন্ট বেছে নিন, তাতে যা যা হয়েছে দেখবেন।"],
    ...LEDGER_LINES
  ),
  "cash-book": page(
    acc("/cash-book"),
    ["Cash book", "ক্যাশ বই"],
    ["Cash that came in and went out", "নগদ টাকা আসা আর যাওয়া"],
    ["title", "All cash that came in and went out, and what is left.", "নগদ কত এসেছে, কত গেছে আর কত আছে।"],
    ...LEDGER_LINES
  ),
  "bank-book": page(
    acc("/bank-book"),
    ["Bank book", "ব্যাংক বই"],
    ["Money in each bank account", "প্রতিটা ব্যাংক অ্যাকাউন্টের টাকা"],
    ["title", "Compare this page with the statement from your bank.", "এই পেজ ব্যাংকের স্টেটমেন্টের সাথে মিলিয়ে দেখুন।"],
    ...LEDGER_LINES
  ),
  "trial-balance": page(
    acc("/trial-balance"),
    ["Trial balance", "ট্রায়াল ব্যালেন্স"],
    ["Check that the books are equal", "খাতা মিলছে কি না দেখা"],
    ["title", "Every account and its balance is here. The two sides must be equal.", "প্রতিটা অ্যাকাউন্ট আর তার ব্যালেন্স এখানে। দুই পাশ সমান হতে হবে।"],
    ["label:From", "Choose the dates. Then look at the total at the bottom.", "তারিখ বেছে নিন। তারপর নিচের মোট দেখুন।"]
  ),
  "acc-deals": page(
    acc("/deals"),
    ["Opportunities and money", "ডিলের টাকা"],
    ["Profit and unpaid money of each Won deal", "প্রতিটা জেতা ডিলের লাভ আর বাকি টাকা"],
    ["title", "Every Won Opportunity is here with its money.", "প্রতিটা জেতা Opportunity আর তার টাকা এখানে।"],
    ["table", "Open a line to add an invoice, a receipt or a supplier bill.", "ইনভয়েস, রসিদ বা সাপ্লায়ারের বিল যোগ করতে একটা লাইন খুলুন।"]
  ),
  "acc-deal": page(
    acc("/deals/*"),
    ["Money of one deal", "এক ডিলের টাকা"],
    ["Invoices, bills and profit in one place", "ইনভয়েস, বিল আর লাভ এক জায়গায়"],
    ["title", "All the money of one Opportunity is on this page.", "একটা Opportunity-র সব টাকার হিসাব এই পেজে।"],
    ["button:Open in Sales Hub", "Press Open in Sales Hub to see the sales side of it.", "বিক্রির দিকটা দেখতে Open in Sales Hub চাপুন।"]
  ),
  "acc-approvals": page(
    acc("/approvals"),
    ["Waiting for approval", "অনুমোদনের অপেক্ষায়"],
    ["Invoices and bills to check", "যে ইনভয়েস আর বিল দেখা বাকি"],
    ["title", "Only a Super Admin can approve these.", "এগুলো শুধু Super Admin অনুমোদন করতে পারেন।"],
    ["table", "Open a line to read it before you decide. The oldest should not wait long.", "সিদ্ধান্তের আগে লাইনটা খুলে পড়ুন। পুরোনোটা যেন বেশি দিন না থাকে।"]
  ),
  "customer-ageing": page(
    acc("/customer-ageing"),
    ["Customer ageing", "কাস্টমারের কাছে পাওনা"],
    ["What customers still owe us", "কাস্টমার এখনো কত দেয়নি"],
    ["title", "Money that customers did not pay yet, by how late it is.", "কাস্টমার যে টাকা এখনো দেয়নি, কত দেরি হয়েছে তা সহ।"],
    ["button:Statement", "Press Statement to make a paper you can send to the customer.", "কাস্টমারকে পাঠানোর কাগজ বানাতে Statement চাপুন।"]
  ),
  "supplier-ageing": page(
    acc("/supplier-ageing"),
    ["Supplier ageing", "সাপ্লায়ারের পাওনা"],
    ["What we still owe suppliers", "আমরা সাপ্লায়ারকে এখনো কত দিইনি"],
    ["title", "Money we did not pay to suppliers yet, by how late it is.", "সাপ্লায়ারকে যে টাকা এখনো দেওয়া হয়নি, কত দেরি হয়েছে তা সহ।"],
    ["table", "Pay the most overdue ones first.", "যেটার দেরি সবচেয়ে বেশি, সেটা আগে দিন।"]
  ),
  "vat-summary": page(
    acc("/vat-summary"),
    ["VAT summary", "VAT-এর হিসাব"],
    ["VAT for the dates you choose", "আপনার বেছে নেওয়া তারিখের VAT"],
    ["title", "Use this page when you prepare the VAT return.", "VAT রিটার্ন তৈরির সময় এই পেজ দেখুন।"],
    ["stats", "Difference is VAT on invoices less VAT on supplier bills.", "Difference মানে ইনভয়েসের VAT থেকে সাপ্লায়ার বিলের VAT বাদ।"]
  ),
  "income-statement": statement(
    "income-statement",
    ["Income statement", "আয়ের হিসাব"],
    ["Did we make money?", "আমরা লাভ করেছি কি?"],
    "Money earned, less costs. The last line is the profit or the loss.",
    "আয় থেকে খরচ বাদ। শেষ লাইনে লাভ বা ক্ষতি।"
  ),
  "balance-sheet": statement(
    "balance-sheet",
    ["Balance sheet", "ব্যালেন্স শিট"],
    ["What we own and what we owe", "আমাদের কী আছে আর কত দেনা"],
    "What the company owns and owes on one day. The two totals must be equal.",
    "এক দিনে কোম্পানির কী আছে আর কত দেনা। দুই মোট সমান হতে হবে।"
  ),
  "changes-in-equity": statement(
    "changes-in-equity",
    ["Changes in equity", "মালিকদের অংশ"],
    ["How the owners' share changed", "মালিকদের অংশ কীভাবে বদলেছে"],
    "See how the owners' share went up or down in these dates.",
    "এই তারিখগুলোর মধ্যে মালিকদের অংশ বেড়েছে না কমেছে দেখুন।"
  ),
  "cash-flow": page(
    of(MONEY, "/statements/cash-flow"),
    ["Cash flow", "নগদ টাকার চলাচল"],
    ["Where cash came from and went", "নগদ কোথা থেকে এল, কোথায় গেল"],
    ["title", "Profit is not the same as cash. This page shows only cash.", "লাভ আর নগদ টাকা এক নয়। এই পেজে শুধু নগদ দেখা যায়।"],
    ["label:From", "Choose the dates you want to see.", "যে তারিখগুলো দেখতে চান তা বেছে নিন।"]
  ),
  "annexure-a": statement(
    "annexure-a",
    ["Annexure-A", "Annexure-A (সম্পদের তালিকা)"],
    ["Equipment and its value, for the statements", "হিসাবের সাথে দেওয়ার জন্য সম্পদ আর তার দাম"],
    "This list of equipment goes with the statements.",
    "জিনিসের এই তালিকা হিসাবগুলোর সাথে যায়।"
  ),
  "statement-notes": page(
    of(MONEY, "/statements/notes"),
    ["Notes", "হিসাবের নোট"],
    ["Text printed after the statements", "হিসাবের পরে যে লেখা ছাপা হয়"],
    ["title", "These notes are printed after the statements.", "এই নোটগুলো হিসাবের পরে ছাপা হয়।"],
    ["button:Add note", "Press Add note. Give it a number, a title and the text.", "Add note চাপুন। নম্বর, শিরোনাম আর লেখা দিন।"]
  ),
} satisfies Record<string, PageGuide>

const PERSON: Line = ["label:Whose figures to show", "Choose one person here. They stay chosen on the other pages.", "এখানে একজনকে বেছে নিন। অন্য পেজে গেলেও তিনি বাছা থাকবেন।"]

const sales = {
  "sales-summary": page(
    ["/sales"],
    ["Summary", "Summary (এক নজরে)"],
    ["Are we on track this year?", "এ বছর আমরা ঠিক পথে আছি কি?"],
    ["title", "This page shows the year in charts.", "এই পেজে পুরো বছর চার্টে দেখা যায়।"],
    PERSON,
    ["panel:Won this year, against the yearly target", "The bar is what was won. The line is the yearly target.", "বারটা মানে কত জেতা হয়েছে। দাগটা মানে বছরের টার্গেট।"],
    ["panel:Won each month", "Point at a month, or tap it, to see the exact amount.", "ঠিক অঙ্কটা দেখতে মাসের ওপর মাউস রাখুন বা চাপুন।"],
    ["panel:Money still open", "This money is not won yet. Commit is the most sure.", "এই টাকা এখনো জেতা হয়নি। Commit সবচেয়ে নিশ্চিত।"]
  ),
  "sales-todo": page(
    ["/sales/overview/to-do"],
    ["What needs doing", "What needs doing (কী করতে হবে)"],
    ["Find the work to do first", "কোন কাজ আগে করবেন"],
    ["title", "Start your day on this page.", "এই পেজ দেখে দিন শুরু করুন।"],
    ["panel:Do these first", "The most urgent is at the top. Press a line to see the records behind the number.", "সবচেয়ে জরুরিটা ওপরে। সংখ্যার পেছনের রেকর্ড দেখতে লাইনে চাপুন।"],
    ["panel:Work for each person", "See who has too much work.", "কার হাতে বেশি কাজ তা দেখুন।"],
    ["panel:All clear", "There is nothing to do on these lines now.", "এই লাইনগুলোতে এখন কিছু করতে হবে না।"]
  ),
  "sales-targets": page(
    ["/sales/overview/targets"],
    ["Targets", "Targets (টার্গেট)"],
    ["Target and won for each quarter", "প্রতি তিন মাসের টার্গেট আর জেতা"],
    ["title", "A year has four quarters. Each one has its own target.", "এক বছরে চারটা ভাগ। প্রতি ভাগের নিজের টার্গেট আছে।"],
    ["panel:Target and won, each quarter", "If a quarter is missed, the missing amount moves to the next quarter.", "কোনো ভাগে কম হলে বাকি টাকা পরের ভাগে যোগ হয়।"],
    ["panel:Yearly target", "The yearly target of each person is here. Only some people may change it.", "প্রত্যেকের বছরের টার্গেট এখানে। শুধু কয়েকজন এটা বদলাতে পারেন।"],
    ["panel:Margin", "Margin is what is left after the costs.", "Margin মানে খরচ বাদ দিয়ে যা থাকে।"]
  ),
  "sales-team": page(
    ["/sales/overview/team"],
    ["Team", "Team (টিম)"],
    ["Compare the people in Sales", "Sales-এর মানুষদের তুলনা"],
    ["title", "The results of every person in Sales are here.", "Sales-এর প্রত্যেকের ফলাফল এখানে।"],
    ["panel:Money still open, each person", "This money is not won yet. A person with little may need new Opportunities.", "এই টাকা এখনো জেতা হয়নি। কারো কম থাকলে তার নতুন Opportunity লাগতে পারে।"],
    ["button:See more", "Press See more to open the Summary of one person.", "একজনের Summary খুলতে See more চাপুন।"]
  ),
  "sales-heatmap": page(
    ["/sales/overview/heatmap"],
    ["Heatmap", "Heatmap (কোথায় কী বিক্রি করা যায়)"],
    ["Which account can buy which product", "কোন কাস্টমার কোন পণ্য কিনতে পারে"],
    ["title", "See where you can offer each product.", "কোন পণ্য কোথায় বিক্রির চেষ্টা করা যায় দেখুন।"],
    PERSON,
    ["section", "Press a group to see its products. Press a product to see the accounts.", "পণ্য দেখতে গ্রুপে চাপুন। কাস্টমার দেখতে পণ্যে চাপুন।"]
  ),
  "sales-payments": page(
    ["/sales/overview/payments"],
    ["Payments", "Payments (বাকি টাকা)"],
    ["Invoices that are not fully paid", "যে ইনভয়েসের টাকা পুরো আসেনি"],
    ["title", "Every invoice that still has money to pay is here.", "যেসব ইনভয়েসের টাকা বাকি, সব এখানে।"],
    ["panel:Money customers still owe", "The bars show how late the money is. Press one to see only those invoices.", "বারগুলোতে দেখা যায় টাকা কত দেরি। শুধু সেই ইনভয়েস দেখতে একটায় চাপুন।"],
    ["label:Sort the invoices", "Put the latest or the biggest at the top.", "সবচেয়ে দেরি বা সবচেয়ে বড়টা ওপরে আনুন।"]
  ),
  "sales-accounts": page(
    ["/sales/accounts", "/sales/my-accounts"],
    ["Sales Accounts", "Sales Account (কাস্টমার কোম্পানি)"],
    ["The companies we sell to", "যেসব কোম্পানিতে আমরা বিক্রি করি"],
    ["title", "Each company we sell to is one Sales Account. It has one Owner.", "প্রতিটা কাস্টমার কোম্পানি একটা Sales Account। তার একজন Owner থাকেন।"],
    ["button:New Sales Account", "Search first. If the company is not here, press New Sales Account.", "আগে খুঁজে দেখুন। কোম্পানিটা না থাকলে New Sales Account চাপুন।"],
    ["label:Search accounts", "Search by name, industry or owner.", "নাম, ব্যবসার ধরন বা Owner দিয়ে খুঁজুন।"],
    ["label:Needs you", "Press one to see only the accounts that need work.", "যেসব account-এ কাজ দরকার, শুধু সেগুলো দেখতে একটা চাপুন।"],
    ["table", "Open an account to see its contacts, meetings and Opportunities.", "Contact, মিটিং আর Opportunity দেখতে একটা account খুলুন।"]
  ),
  "sales-account": page(
    ["/sales/accounts/*"],
    ["One Sales Account", "একটা Sales Account"],
    ["Everything about one company", "এক কোম্পানির সবকিছু"],
    ["title", "Everything about one company is on this page.", "এক কোম্পানির সবকিছু এই পেজে।"],
    ["tabs", "About shows how the account is doing. On a phone, More has the other tabs.", "About-এ account কেমন চলছে দেখুন। ফোনে বাকি ট্যাবগুলো More-এ আছে।"],
    ["button:Add a challenge", "Write the problems this customer has today. One Opportunity can solve each of them.", "এই কাস্টমারের এখনকার সমস্যাগুলো লিখুন। প্রতিটা একটা Opportunity দিয়ে সমাধান করা যায়।"]
  ),
  "sales-contacts": page(
    ["/sales/contacts"],
    ["Contacts", "Contacts (কাস্টমারের মানুষ)"],
    ["The people at our accounts", "কাস্টমার কোম্পানির মানুষ"],
    ["title", "The people you talk to at each company are here.", "প্রতিটা কোম্পানিতে যাদের সাথে কথা হয়, তারা এখানে।"],
    ["button:Add contact", "Press Add contact after you meet a new person.", "নতুন কারো সাথে দেখা হলে Add contact চাপুন।"],
    ["button:What do these roles mean?", "Not sure which role to choose? Press this.", "কোন role বাছবেন বুঝতে না পারলে এখানে চাপুন।"]
  ),
  "sales-opportunities": page(
    ["/sales/opportunities"],
    ["Opportunities", "Opportunities (বিক্রির সুযোগ)"],
    ["Every sale you may win", "যেসব বিক্রি জেতা যেতে পারে"],
    ["title", "One Opportunity is one sale you hope to make.", "একটা Opportunity মানে একটা বিক্রির সুযোগ।"],
    ["label:Which Opportunities", "Before Quotation shows the ones that did not get a price yet.", "যেগুলোতে এখনো দাম দেওয়া হয়নি, সেগুলো Before Quotation-এ।"],
    ["button:Mine only", "Press Mine only to see just your own.", "শুধু নিজেরগুলো দেখতে Mine only চাপুন।"],
    ["table", "Open one to change its stage, quotation or status. Start a new one from its account.", "ধাপ, কোটেশন বা অবস্থা বদলাতে একটা খুলুন। নতুনটা তার account থেকে শুরু করুন।"]
  ),
  "sales-opportunity": page(
    ["/sales/opportunities/*"],
    ["One Opportunity", "একটা Opportunity"],
    ["Move one Opportunity forward", "একটা Opportunity এগিয়ে নেওয়া"],
    ["title", "This is one Opportunity, from the first talk to Won or Lost.", "এটা একটা Opportunity, প্রথম কথা থেকে Won বা Lost পর্যন্ত।"],
    ["button:Change day", "Change the tentative closing here. The Funnel shows the same day.", "Tentative closing এখানেই বদলান। Funnel-এও একই দিন দেখাবে।"],
    ["tabs", "Use Workflow to change the stage. Use Status to say Won, Lost or Cancelled.", "ধাপ বদলাতে Workflow। Won, Lost বা Cancelled বলতে Status।"]
  ),
  "sales-projects": page(
    ["/sales/projects"],
    ["Won Projects", "Won Projects (জেতা কাজ)"],
    ["Deliver what we sold", "যা বিক্রি হয়েছে তা পৌঁছে দেওয়া"],
    ["title", "Work and deliveries from Won Opportunities are here.", "জেতা Opportunity-র কাজ আর ডেলিভারি এখানে।"],
    ["stats", "Late and Blocked need help first.", "Late আর Blocked-এ আগে সাহায্য লাগবে।"],
    ["table", "Open one to see its tasks, dates and documents.", "কাজ, তারিখ আর কাগজপত্র দেখতে একটা খুলুন।"]
  ),
  "sales-project": page(
    ["/sales/projects/*"],
    ["One project", "একটা প্রজেক্ট"],
    ["Plan and follow one project", "একটা প্রজেক্টের কাজ দেখা"],
    ["title", "The plan of one project is on this page.", "একটা প্রজেক্টের পুরো পরিকল্পনা এই পেজে।"],
    ["tabs", "Tasks has the work. Daily Log says what was done each day.", "Tasks-এ কাজগুলো। Daily Log-এ কোন দিন কী হয়েছে।"]
  ),
  "sales-delivery": page(
    ["/sales/projects/product/*"],
    ["Product delivery", "পণ্য ডেলিভারি"],
    ["Follow what must be delivered", "কী পৌঁছে দিতে হবে দেখা"],
    ["title", "This sale has products to deliver, but no project.", "এই বিক্রিতে পণ্য পৌঁছে দিতে হবে, আলাদা প্রজেক্ট নেই।"],
    ["panel:Products", "Keep the delivery and warranty dates of each product here.", "প্রতিটা পণ্যের ডেলিভারি আর ওয়ারেন্টির তারিখ এখানে রাখুন।"]
  ),
  "sales-meetings": page(
    ["/sales/meetings"],
    ["Meetings", "Meetings (মিটিং)"],
    ["Plan visits and calls", "দেখা করা আর কল ঠিক করা"],
    ["title", "Your visits, office meetings and online calls are here.", "কাস্টমারের কাছে যাওয়া, অফিসের মিটিং আর অনলাইন কল এখানে।"],
    ["button:Schedule a meeting", "Press Schedule a meeting. Add everyone from our side who will go.", "Schedule a meeting চাপুন। আমাদের পক্ষ থেকে যারা যাবেন সবাইকে যোগ করুন।"],
    ["button:Completed", "After the meeting, press Completed. Then you can write the minutes.", "মিটিং শেষে Completed চাপুন। তারপর minutes লেখা যায়।"]
  ),
  "sales-minutes": page(
    ["/sales/meetings/minutes"],
    ["Meeting Minutes", "Meeting Minutes (মিটিংয়ের লেখা)"],
    ["Write what was said in a meeting", "মিটিংয়ে কী কথা হলো লেখা"],
    ["title", "After a meeting, write down what was said. You send it to the customer.", "মিটিংয়ের পর কী কথা হলো লিখুন। এটা কাস্টমারকে পাঠানো হয়।"],
    ["button:Write the minutes", "Press Write the minutes for a meeting that still waits.", "যে মিটিংয়ের লেখা বাকি, সেখানে Write the minutes চাপুন।"],
    ["label:Search minutes", "Find old minutes by meeting or account.", "মিটিং বা account দিয়ে পুরোনো লেখা খুঁজুন।"]
  ),
  "sales-minutes-write": page(
    ["/sales/meetings/minutes/*"],
    ["Write the minutes", "Minutes লেখা"],
    ["Fill in, check, then send", "লিখুন, দেখুন, তারপর পাঠান"],
    ["title", "These are the minutes of one meeting.", "এটা একটা মিটিংয়ের minutes।"],
    ["button:Preview", "Press Preview to see the page as the customer will see it.", "কাস্টমার যেমন দেখবে তেমন দেখতে Preview চাপুন।"],
    ["button:Download for sending", "Press Download for sending when everything is right.", "সব ঠিক থাকলে Download for sending চাপুন।"]
  ),
  "sales-tasks": page(
    ["/sales/tasks"],
    ["Tasks and Logs", "Tasks and Logs (কাজ আর দিনের লেখা)"],
    ["Work to do, and work you did", "যে কাজ বাকি আর যা করেছেন"],
    ["title", "Tasks are work still to do. Logs are work already done.", "Tasks মানে যে কাজ বাকি। Logs মানে যা করা হয়েছে।"],
    ["label:What did you do?", "Did some work? Write it here, pick the type and save.", "কোনো কাজ করেছেন? এখানে লিখুন, ধরন বাছুন, তারপর সেভ করুন।"],
    ["button:Add a future task", "Press Add a future task so you do not forget a follow-up.", "ফলো-আপ যেন ভুলে না যান, তাই Add a future task চাপুন।"],
    ["label:Tasks or Logs", "Press the circle when a task is done. Then plan the next one.", "কাজ শেষ হলে গোল ঘরটা চাপুন। তারপর পরেরটা ঠিক করুন।"]
  ),
  "sales-funnel": page(
    ["/sales/funnel"],
    ["Funnel", "Funnel (সাপ্তাহিক দেখা)"],
    ["Quoted Opportunities, checked each Saturday", "দাম দেওয়া Opportunity, প্রতি শনিবার দেখা হয়"],
    ["title", "An Opportunity comes here when its quotation goes out. It leaves when it is Won, Lost or Cancelled.", "কোটেশন গেলে Opportunity এখানে আসে। Won, Lost বা Cancelled হলে চলে যায়।"],
    ["label:Search the funnel", "Find an Opportunity by its number, name or account.", "নম্বর, নাম বা account দিয়ে Opportunity খুঁজুন।"]
  ),
  "sales-weekly": page(
    ["/sales/funnel/weekly"],
    ["Weekly funnel report", "Weekly funnel report (সাপ্তাহিক রিপোর্ট)"],
    ["What each seller did this week", "এই সপ্তাহে কে কী করেছেন"],
    ["title", "Each person's work from Sunday to Thursday. Work saved on Friday or Saturday is in the next week.", "রবি থেকে বৃহস্পতি প্রত্যেকের কাজ। শুক্র বা শনিবারে সেভ করা কাজ পরের সপ্তাহে থাকে।"],
    ["button:Week before", "Look at an older week.", "আগের সপ্তাহ দেখুন।"]
  ),
  "sales-settings": page(
    ["/sales/settings"],
    ["Sales Settings", "Sales Settings (সেটিংস)"],
    ["How the Sales Hub works for everyone", "সবার জন্য Sales Hub কীভাবে চলে"],
    ["title", "A change here is for everyone in Sales. Each part says who may change it.", "এখানে বদলালে Sales-এর সবার জন্য বদলায়। কে বদলাতে পারেন তা প্রতি অংশে লেখা আছে।"],
    ["button:Add a section", "New minutes start with these sections. Old minutes stay as they are.", "নতুন minutes এই অংশগুলো দিয়ে শুরু হয়। পুরোনোগুলো আগের মতো থাকে।"]
  ),
} satisfies Record<string, PageGuide>

export const PAGE_GUIDES = { ...people, ...money, ...assets, ...control, ...accounting, ...sales }
export type PageGuideId = keyof typeof PAGE_GUIDES
export const pageGuideOf = (id: PageGuideId): PageGuide => PAGE_GUIDES[id]

/** The one step of a page guide, as it is saved. */
export const LOOK = "look"

/** The first page of a role has a list. The KPI pages have their own guides. The accounting guide is itself a guide. */
export const PAGES_WITHOUT_GUIDE = [/^\/(employee|manager|hr|finance|admin)$/, /\/kpi(\/|$)/, /\/accounting\/guide$/]

const byPath = new Map(
  Object.entries(PAGE_GUIDES).flatMap(([id, guide]) => guide.paths.map((path) => [path, id as PageGuideId] as const))
)

export function pageGuideAt(pathname: string): PageGuideId | null {
  return byPath.get(pathname) ?? byPath.get(pathname.replace(/\/[^/]+$/, "/*")) ?? null
}
