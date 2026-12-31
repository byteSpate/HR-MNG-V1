# HR & Payroll

The language of the HR and payroll domain as this system models it. A glossary only —
no implementation detail, no specs, no decisions. Decisions live in `docs/adr/`.

## Assets

**Asset**:
One piece of company property with an identity of its own — a laptop, a monitor, a chair,
a perpetual software licence. Something that can be held by one person at a time and given
back.
_Avoid_: item, equipment, device (all three are narrower than what the register holds)

**Asset Category**:
The kind of thing an Asset is — Laptop, Monitor, Chair. What a person asks for when they
have no particular unit in mind.
_Avoid_: type, asset type

**Supply**:
Something issued by quantity rather than by identity — paper, pens, printer ink. Requested
and issued like an Asset, but no individual unit is ever recorded, held, tracked or returned.
Ten pens is one fact, not ten rows.
_Avoid_: consumable (a different thing here — see below), stationery (one example of many),
stock, inventory

**Consumable**:
An Asset that is issued and never expected back — a mouse, a keyboard, a headset. Still one
row with its own tag and its own custody record; it is simply never chased at exit. A
Consumable is _individually recorded_ and a Supply is not, which is the whole difference
between them.

**Classification**:
Whether an Asset Category is IT or non-IT. A property of the category, never of a single
Asset and never of a Request — a chair is non-IT no matter who asks for it or why.

**Custody**:
The fact that a named employee currently holds an Asset and is accountable for it. Distinct
from where the Asset physically is: a machine at the repair vendor is still in someone's
custody.
_Avoid_: possession, ownership (the company owns it throughout; only custody moves)

**Assignment**:
One episode of custody, from handover to return. A closed Assignment is a permanent record
of who held what, when, and in what condition at both ends.
_Avoid_: allocation, issue, checkout

**Holder**:
The employee an Asset is currently assigned to.
_Avoid_: owner, user, assignee

**Acknowledgement**:
The Holder's own confirmation that they received an Asset. Its absence means the company
says they hold it and they have not said so — a chase, not an error.

## Requests

**Request**:
An employee's ask concerning company property: to be given something, to have something
fixed, or to hand something back. Approved or refused by one person for the whole company;
carried out by someone else.
_Avoid_: **requisition** (means specifically an ask to _procure_, and so is wrong for the
fix and hand-back kinds), ticket, application

**Request Kind**:
Which of the three asks a Request is — for a new thing, for a repair, or to hand something
back. The kind decides what the Request must name, and what act closes it.

**Fulfilment**:
The act that closes a Request by doing the thing asked for. Not a second approval — deciding
_yes_ and actually handing over a monitor are two separate facts, and a Request can sit
approved and unfulfilled for a long time. What fulfilment _is_ depends on the kind: handing
over an Asset, issuing a quantity of a Supply, sending a thing to a repairer, or taking a
thing back.

**Recovery**:
A debt raised against an employee for an Asset that was lost, damaged or never returned.
The amount is a person's judgement, never a computed figure.
_Avoid_: charge, penalty, fine

## Spending

**Operating Cost**:
One bill for something the company consumes rather than owns — a month's rent, electricity,
a month of a software subscription. Belongs to the month it is _for_, not the month it was
paid.
_Avoid_: expense (reserved for money an employee laid out and claims back), overhead

**Commitment**:
A recurring obligation that explains a series of Operating Costs — a tenancy, a cleaner's
retainer, a monthly subscription. Answers "why do we expect a bill for this every month?".
_Avoid_: contract, subscription, standing order

**Capitalisation**:
Recording an Asset's purchase in the ledger, so that it can be depreciated. The line that
separates an Asset from an Operating Cost: what is capitalised is owned and wears out over
years; what is not is consumed in its month.

## Sales

**Sales Account**:
A company we may do business with — now or later. Always both words, never bare "Account",
because **Account** already means a line in the chart of accounts and the two live in the
same application.
_Avoid_: account, client, lead, prospect, customer (until its first Opportunity is Won —
then it is also a **Customer**, on the accounting screens)

**Owner**:
The one employee answerable for a Sales Account. Every Sales Account has exactly one, and
reminders and nudges go to them. Others may also be assigned and may record work; only the
Owner is the answer to "whose account is this?".
_Avoid_: assignee (means anyone with access, not the answerable one), rep, account manager
(that is the vendor's person — see **OEM AM**)

**Sales Team**:
The **app team** or the **network team**. A person's team is set by HR beside their Sales Hub
access; an Opportunity's team is its **Track** (Software Development or Networking). On a shared
account a person works their own team's Opportunities, and always the ones they own. A person with
no team works both. It is the one rule behind the Funnel, Won Projects, the Hand-over and the KPI
counts (`server/src/modules/sales/sales.team.ts`).
_Avoid_: department (a department is where HR places a person; it is only the first guess).

**Collaborator**:
A person, other than the Owner, who is added to a Sales Account and may work on it: edit it,
add Sales Contacts, log calls. A Collaborator is not answerable for the Sales Account; the
Owner is. On the account's Opportunities a Collaborator has the same power as the Owner, and
every ongoing, quoted one of their own **Sales Team** is in their own Funnel too. Only the Owner can give the Sales Account to
someone else, and a Won still counts for the Opportunity Owner alone. The Opportunity Owner of
any Opportunity on a Sales Account is always its Owner or
one of its Collaborators.
_Avoid_: assignee, helper, member

**Opportunity Owner**:
The one employee running a particular deal. Usually the account's **Owner**, but not
always: one company may have a firewall deal run by one person and a switching deal run by
another. Whose account it is and whose deal it is are two different questions.
_Avoid_: owner unqualified when both are in the room

**Sales Contact**:
A named person at a Sales Account, with their own phone and email. A Sales Account may have
several — typically a procurement lead and a technical lead. One is marked primary.
_Avoid_: contact person (singular by implication), lead

**Verified**:
Said of a Sales Contact whose phone and email someone has actually reached. The starting
state is unverified, and a contact can also be recorded as unreachable or invalid. Distinct
from merely having a phone number written down.

**Opportunity**:
One potential deal under a Sales Account — a named requirement, the products that answer
it, a value, a closing date, an outcome. A Sales Account collects many Opportunities over
the years, and losing one says nothing about the Sales Account itself.
_Avoid_: **deal** (the owner ruled on 2026-09-28 that the word is not used at all, in the
interface or in talk), funnel entry, pipeline item, project (a **Project** is the delivery
work after an Opportunity is Won)

**Line Item**:
One product on an Opportunity — what it is, whose it is, how many, what it costs. An
Opportunity that needs a firewall and twelve access points has two Line Items. Their
values are detail; the Opportunity's own value is the deal.
_Avoid_: product (that is the name written on a Line Item, not the row), BOM, item

**Status**, **Technical Stage**:
Two different questions about one Opportunity. **Status** is the outcome: did we get it?
Ongoing, Won, Lost, Canceled. **Technical Stage** is the position while it is still Ongoing:
how far has our technical and sales work got, and who are we waiting on? It stops meaning
anything once the Status is settled, but it is kept, because losing at On Deck and losing
after Bid & Submission are different failures.
Won, Lost and Canceled are final: nobody reopens an Opportunity. A Status set by mistake is
**corrected**, by a Sales Admin or the Super Admin, with a reason kept in its History.
An Opportunity added by mistake is **deleted**. Anyone who works the Sales Account may delete an
Ongoing one; only a Sales Admin or the Super Admin may delete a closed one. Nobody can delete one
with money, a delivered product, project work or a Hand-over to the Software team on it.
The Networking list: **On Deck**, **Discovery & Qualification**, **Solutioning**, **Demo /
POC**, **Bid & Submission**, **Technical Win**, **Technical Loss**.
The Software Development list: **On Deck**, **Requirement Gathering**, **BRD & SRS**, **Demo
/ POC**, **Proposal Submission**, **Technical Win**, **Technical Loss**.
**Bid & Submission** and **Proposal Submission** are the quote stages. **Technical Win** and
**Technical Loss** say whether the customer accepted our solution. They never change the
Status by themselves.
_Avoid_: work stage (the old name); using Status and Stage for each other; phase, step,
state; **Closing** (that is Status Won, not a Technical Stage)

**Sales stage**:
Where the customer is in buying, in ten steps, beside the Technical Stage. The two are
separate: two different people may look after them, and moving one never moves the other.

**Stage date**:
The day an Opportunity really reached a stage, which is often earlier than the day somebody
saved it. Each Technical Stage and sales stage has its own. A day nobody knows says so.
_Avoid_: using the day a stage was saved as the day it happened

**Forecast**:
How sure an Ongoing Opportunity is, read from its sales stage (where the customer is in
buying) and never typed in. **Pipeline** is sales stages 1 to 4, **Best Case** is 5 to 7,
**Commit** is 8 to 10. With no sales stage it is Not set. A settled Opportunity has no
Forecast: its Status says what happened.
_Avoid_: probability, confidence; using Pipeline for the whole list of Opportunities

**Proposal**:
What we send a customer for a software Opportunity once the SRS is agreed: scope,
deliverables, timeline, cost, team, assumptions and terms. It is the software Opportunity's
quotation; sending it is what puts the Opportunity in the funnel. It leaves the funnel when it is
Won, Lost or Cancelled.
_Avoid_: BRD, BRS (the BRD is the business need written down, with no price or team),
quotation (the Networking word)

**Module**:
One piece of software on a Software Development Opportunity: "HR module", "Payroll module".
A name, what it covers, and a price. The software Opportunity's counterpart of a **Line
Item**, with no OEM, model, quantity, supplier or margin, because nothing is bought.
A software Opportunity has Modules only; a Networking Opportunity has Line Items only.
_Avoid_: product, feature, component

**Next Step**:
The one thing that happens next on an Opportunity, in the words of whoever is doing it.
Always exactly one, always current. What it used to say lives in the History.
_Avoid_: action, task (an **Action Item** is a thing with an owner and a due date; a Next
Step is a note on the deal)

**Target**, **Achievement**:
How many deals an employee was asked to close in a quarter, and how many they actually
closed. Both are counts of deals, not sums of money — the value of a deal is a separate
fact and is never what a Target measures. Achievement is counted, never typed. A quarter
with no Target has an Achievement all the same.
_Avoid_: quota, goal, forecast (a forecast is what we expect; a Target is what was asked)

**Credit**:
The record of who closed a deal, fixed at the moment it was Won and never moved again. It
is taken from the **Opportunity Owner** of that day. Handing an account to someone else
changes who works it from now on; it never changes who closed what.
_Avoid_: attribution, commission (nothing here concerns pay)

**Quarter**:
A calendar quarter — January to March is the first. Deliberately **not** the financial
year, which starts in July here and governs the ledger. Sales counts its year one way and
accounting counts it another, and that is on purpose.
_Avoid_: Q1 unqualified when a financial year is also in the room, period (an
**Accounting Period** is a month in the ledger)

**OEM**:
The manufacturer whose product an Opportunity would resell — Cisco, Fortinet. Recorded as
written text, not chosen from a list.
_Avoid_: vendor, supplier (reserved for whoever we buy from and pay), brand

**OEM AM**:
The account manager **at the OEM** who handles us. Their customer is us. Not to be confused
with the **Owner**, who is our employee handling the Sales Account.
_Avoid_: account manager unqualified

**Sales Admin**, **Sales User**:
The two levels of access to the Sales Hub. Held in addition to a person's HR role, never
instead of it: an EMPLOYEE who is also a Sales User keeps every ordinary employee
permission. A Sales Admin creates Sales Accounts and assigns them; a Sales User works the
ones assigned to them, unless a Sales Admin has turned on the **Permission switch** that lets
Sales Users create their own.
_Avoid_: sales role, sales manager (REPORTING_MANAGER already means manager here)

**Permission switch**:
One action in the Sales Hub that a Sales Admin turns on or off for all Sales Users at once,
such as creating a Sales Account. A switch that is off means off for every Sales User, even
the Owner of the record. A Sales Admin always keeps every action. Some actions have no switch
and stay with Sales Admins: changing the switches, Management Notes, and correcting the Status
of an Opportunity.
_Avoid_: permission alone, toggle, feature flag, role (a role is Sales Admin or Sales User)

**Comment**, **Remark**:
One thing under two names, because the business says it two ways. On an Opportunity it is a
**Comment**; on a Sales Account it is a **Remark**. Either way it is one running list,
appended to and never overwritten, and the two are the same kind of thing written in
different places. The words are not interchangeable in the interface: a deal has Comments,
an account has Remarks.
_Avoid_: note (a **Management Note** is a specific thing), feedback (**Customer Feedback**
is what the customer said, not what we thought)

**Timeline**:
The story of a Sales Account read top to bottom — what people did and what happened.
Distinct from **History**, which is the field-by-field record of what changed on one row.
_Avoid_: audit trail, activity log, feed

**Visit**:
A Meeting held at the customer's own place rather than ours or online. It is a **Meeting**
in every other respect — it is scheduled, it has attendees, and it produces **Meeting
Minutes**. Recording it as a mere contact would lose the minutes, so we do not.
_Avoid_: site visit, call (a **Communication** is the light-touch thing — a phone call, an
email — and never produces minutes)

**Meeting Minutes**:
The written record of what a meeting decided, filled in against a template once the
meeting is marked complete. The point at which the work either finds a **Requirement** or
turns into a **Follow-up**.
_Avoid_: notes (a meeting also carries free notes when it is scheduled, which is a
different thing), MoM

**Requirement**:
Something the customer said they need, found during a meeting. Everything before it is the
same for every department; what happens after it is not. Finding one starts an
**Opportunity**; finding none starts a **Follow-up**.
_Avoid_: need, lead, enquiry

**Follow-up**:
A dated intention to contact a Sales Account again, and the reminder that goes with it.
Each one names its own next date rather than inheriting a company-wide interval. You set
your own; an **Action Item** is the same kind of thing handed to you by someone else.
_Avoid_: reminder (the email is a reminder; the Follow-up is the plan), task, call-back

**Action Item**:
Something management decided in a **Funnel Meeting** that a named person must do by a
named date. Mechanically identical to a Follow-up; the difference is who set it, and that
difference is worth a separate word because it changes who is answerable.
_Avoid_: task, todo, assignment (**Assignment** already means custody of an Asset here)

**Lost**:
An Opportunity that went to a competitor. We were in the running and someone else won it.
Always carries a reason.
_Avoid_: canceled, failed, dead

**Canceled**:
An Opportunity the customer abandoned — they no longer need it, or the project moved away.
Nobody won it, so it is not a competition we lost. Always carries a reason.
_Avoid_: lost, dropped, closed

**Active**, **Inactive**, **Do Not Contact**:
The three states a Sales Account can be in. Inactive means nobody is working it right now
but we may again; Do Not Contact means they asked us to stop, and it suppresses every
Follow-up and reminder without deleting a word of the history.
_Avoid_: dormant, archived, deleted, closed

**Hand-over**:
The Networking team passing the software part of a deal to the Software Development team.
The software work becomes its own Opportunity, linked to the networking one, with its own
owner, value and Deal Profit: two Opportunities, and so two **Projects**. Software Development can
also win an Opportunity on its own, with no Hand-over. Only a Networking Opportunity whose
**Software needed** is Yes can be handed over, at any point before or after it is Won, and
only once. A Hand-over cannot be undone; the software Opportunity can still end Lost or
Canceled, and the link between the two stays.
_Avoid_: transfer, reassign (reassigning changes the **Opportunity Owner**; a Hand-over
creates a second deal)

**Document link**:
A web address pointing at a file kept outside the app (Google Drive, for example), added to
an Opportunity with a name and the Stage it belongs to: "SRS v2", "Proposal v1". Every version
stays in the list; nothing is overwritten. Never required to change Stage.
_Avoid_: attachment (the app stores the file itself), document (the file, not the link)

## Receivables and Payables

**Customer**:
The company we send invoices to and who owes us money. Not a person (that is a **Sales
Contact**) and not a deal. A Sales Account becomes a Customer the day its first Opportunity
is Won: same company, same record, a new name on the accounting screens. Before that it has
no invoices, so it cannot be one.
_Avoid_: client, buyer, debtor

**Customer PO**:
The customer's own written order for one Won Opportunity. Every Customer PO belongs to
exactly one Opportunity; when one paper covers two (the network work and the software work),
it is recorded twice, once per Opportunity, under the same PO number. Distinct from anything
we send a **Supplier**.
_Avoid_: sales order, PO unqualified

**Supplier**:
The company we buy from and pay: Star Tech, Smart Technologies. Not the **OEM**, which is
the company that makes the product (Fortinet). Each product line on a deal names its
Supplier, and its OEM brand as text. A sales person can add a Supplier by name from the
product line; Finance fills in its other details later.
_Avoid_: vendor, seller

**Supplier Bill**:
What a Supplier charges us for goods or services bought for one deal. Every bill belongs to
exactly one Opportunity; paper covering two deals is entered as two bills. There are no bills
for company costs: rent and electricity are **Operating Costs**, and a laptop is an **Asset**
purchase.
_Avoid_: purchase invoice, expense (reserved for money an employee laid out)

**Money section**:
The part of a deal's page that holds all of that deal's money, top to bottom: the Customer
PO, what we bought (Supplier Bills and payments), what we invoiced, and what was paid, with
Sold, Cost, Profit and Still owed at the top. The same component shows on the Sales Hub deal
page and on Finance's Deals list. Settled 2026-09-24 (`specs/accounting/2026-09-24-deal-money-design.md`).
_Avoid_: deal ledger, deal account

**Waiting for approval**:
The one list of draft invoices, Supplier Bills and Credit Notes across all deals, for a Super
Admin to **Approve** or **Send back** with a note. A sent-back draft leaves the list until the
person who prepared it saves it again. Receipts and supplier payments never wait here: they
count as soon as they are saved.
_Avoid_: approval queue, inbox

**VAT code**:
A VAT rate a line can use. The app starts with one, Standard 15%. Finance adds and edits them
in Settings; a changed rate applies to new lines only.
_Avoid_: tax code, VAT class

**Direct Department**:
A Department that earns the company's revenue: Network & Security and Software Development.
Every Won Opportunity belongs to exactly one. Administrative Departments such as HR and
Finance are not Direct Departments; their costs are overhead and are never spread onto deals.
_Avoid_: business unit, division, cost centre

**Administration**:
The Department Finance, HR and management staff sit in. Confirmed 2026-09-22, so their
salaries are never mistaken for a Direct Department's cost of sales. An ordinary Department
like any other, just not a Direct one.
_Avoid_: overhead unqualified (that is what its costs are, not the Department's name)

**Credit Note**:
A reduction of an invoice we issued or a bill we received — for a return, a discount or a
mistake. The original is never edited or deleted, and a Credit Note always carries a reason.
_Avoid_: refund (money moving back is a different act), cancellation

**Withheld Tax**:
The part of a payment a Customer keeps and pays to the government on our behalf (VDS or
AIT). Recorded with the payment, so the invoice shows as settled. It is not a discount and
not money we lost.
_Avoid_: discount, short payment

**Deal Profit**:
Shown as **Profit** in a deal's **Money section**: what we invoiced on the deal, before VAT
and less Credit Notes (**Sold**), minus what the things bought for it cost us (**Cost**).
Goods cost counts when the goods are invoiced; services count on the bill date. Salaries are
never in it. It comes from what was booked, unlike the margin a salesperson types on a Line
Item, which is an estimate.
_Avoid_: margin (the estimate), gross profit unqualified

## Weekly Report

**Weekly Report**:
One Sales User's account of one working week, Sunday to Thursday, with the Saturday before
it when something happened that day. Mostly a view of work already recorded elsewhere — the
calls, meetings, deals and tasks of that week — with room for the few things nothing else
records. It reports; it does not hold the business record. Settled in revision §26.
_Avoid_: timesheet (that is hours, and Attendance owns those), status report, log

**Challenges**:
What got in the salesperson's own way with an account on a day: "he was sick and absent",
"the receptionist would not connect me". Typed in the Weekly Report.
_Avoid_: gap, issue

**Gap**:
A shortfall on our company's side that cost us with a customer: "we went after the
enlistment date", "they asked for a company profile we could not provide". Typed in the
Weekly Report.
_Avoid_: challenge (that is the salesperson's own obstacle)

**Other work**:
Work with no Sales Account behind it, written against a day in the person's own words: an
office discussion, learning, an HLD, documentation.
_Avoid_: activity, task (**Task** is a dated to-do with a reminder)

**Software needed**:
Whether a deal's requirement includes software. Kept on the **Opportunity**, and shown in
the Weekly Report as the *Application* column.
_Avoid_: application (the team's column name, but on its own it reads as a job application)

**Sale type**:
What the customer bought on a Won **Opportunity**. It is either a Product sale or a Project.
An older win without a type appears as Not sorted.

**Product sale**:
A Networking sale that needs only delivery. Each product can have a delivery day and a
warranty or licence end date.

**Change request**:
A proposed change to an Application Project. The team records the request, any extra cost
and days, and whether it was agreed or refused. Agreement leaves the sale value and finish
date unchanged.

**Champion**:
A **Contact** who supports us inside the company and helps us win. It is for the whole company,
not for one Opportunity. A person can be a Champion and an Economic Buyer.

**Economic Buyer**:
A **Contact** with the final say on spending the money.

**Sales Manager**:
The role between Sales User and Sales Admin. A Sales Manager sees and works every account and
runs the team, but money, Management Notes and permission switches stay with the Sales Admin.

**Project**:
The work of delivering one Won **Opportunity**: who does it, what it covers, and how far it
has got. Exactly one Opportunity per Project, and at most one Project per Opportunity. It starts when
a solution or Application sale is Won, or later if a Product sale needs work. Its money stays in the Opportunity's **Money section**.
Sales Users do the Project work. Decided 2026-09-28; until then "Project" was the team's
word for the Opportunity itself.
_Avoid_: job, delivery, engagement; using "Project" to mean the Opportunity

**Project Manager**:
The one person answerable for a **Project**. Starts as the **Opportunity Owner** and can be
changed. A name on the Project, not an access level: it gives no role and no new permission
beyond managing that one Project.
_Avoid_: project owner (there is no second answerable person), PM

**Project Team**:
The people doing a Project's work, each with their own responsibility written beside their
name. Chosen by the Project Manager from the Sales Account's Owner and collaborators only;
nobody joins a Project Team without already working the account.
_Avoid_: members, resources, staff

**Project Task**:
A to-do on a Project: what to do, by when, and who on the **Project Team** does it. Pending,
Done or Canceled, nothing more. The third kind of dated to-do beside the **Follow-up** and
the **Action Item**, and the same kind of thing underneath.
_Avoid_: task unqualified, ticket, work item

**Daily Log**:
One line per working day per Project, written by each Project Team member in their **Weekly
Report** while the Project is in progress: what they did that day, or that they did no work
on it. A date and their own words, nothing more.
_Avoid_: timesheet (no hours are recorded), standup, status update

**Milestone**:
A named point in a Project with a target date, ticked when reached. A software Project starts
with Design, Development, Testing, UAT and Deployment; a Networking Project starts with none.
Either can be edited per Project.
_Avoid_: phase, stage (a **Stage** belongs to an Opportunity)

**HLD**:
Written work an employee reports doing for a Sales Account (C5). Not a document with its own
review or approval. Written as **Other work**.

## Funnel Meeting

**Funnel Meeting**:
The Saturday review of the week just finished. Management reads what happened, says what
they think, and decides what changes. It reviews and it decides; it stores almost nothing,
because everything it changes belongs to a record that already exists.
_Avoid_: pipeline review, standup, weekly meeting (a **Meeting** here is with a customer)

**Management Note**:
Something management said about a record during a Funnel Meeting, kept forever and never
overwritten by next Saturday's. Attached to whatever it was about — a Sales Account, an
Opportunity, a Meeting, a Project.
_Avoid_: comment and remark (both mean the ordinary kind an employee writes — see
**Comment**, **Remark**), feedback (**Customer Feedback** is what the customer said, which
is a different thing)
