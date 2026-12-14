# Employee

> **Document status.** Written from the implementation as it stands in this repository (branch `main`, documented 2026-08-07). Every statement below is traceable to a file listed in [Files Reviewed](#files-reviewed). Where the code does not answer a question, the document says **"Not identifiable from current implementation."** rather than guessing.
>
> Companion document: [attendance.md](attendance.md), which consumes several fields this module owns (`joiningDate`, `lastWorkingDay`, `shiftId`, `employmentStatus`, `reportingManagerId`).

---

## Overview

The Employee module owns **the person record** — who works here, what the company knows about them, and who is allowed to know it.

It covers seven capabilities:

1. **Staff account creation** — HR creates a login and an employee record in one step, generating a sequential employee code and a one-time temporary password.
2. **Tiered visibility** — one read model projected five different ways, so the same endpoint serves HR's full directory, Finance's payroll-scoped view, a manager's team view, and the company-wide colleague directory.
3. **Field-level editing** — the employee owns five facts about themselves; HR owns sixteen more; nobody owns the rest.
4. **Document vault** — contracts, national IDs and certificates stored in Cloudinary, delivered only through five-minute signed URLs.
5. **Avatars** — self-or-HR, with cache-busting versioning.
6. **Profile insights** — six months of per-person history charts, scoped by tier.
7. **Lifecycle endpoints** — salary-structure assignment (HR chooses from bands Finance authored) and exit details (which drive gratuity and notice pay).

Two architectural facts matter more than the rest:

**One access matrix, one file.** [employee.access.ts](../../server/src/modules/employee/employee.access.ts) is the single implementation of both the read matrix (`visibilityTierFor` → `projectEmployee`) and the write matrix (`writableFieldsFor`). Everything that reads or writes an employee goes through it — the list endpoint, the detail endpoint, the edit endpoint, My Profile, the directory, the document endpoints, and the leave module. The alternative, role checks written at each call site, is how two copies of the same rule end up disagreeing about whether Finance may see a national ID.

**The client contains no role checks at all.** The server projects by tier, so a group the caller may not see is a **key that is absent from the payload**. Because every group key on `EmployeeView` is optional, a component reading `employee.payroll.bankName` without a guard fails `tsc` rather than crashing at runtime for a viewer whose tier never had it. The client renders edit controls from the server-supplied `editableFields` array, so it never learns a rule.

---

## Business Objective

**The problem.** An HR system's employee record is simultaneously an operational directory, a payroll input, a legal file and a privacy liability. The same table holds a person's designation (which every colleague may see), their national ID (which almost nobody should), and their bank account number (which is the target of the classic payroll-diversion attack). A single "employee" endpoint that returns everything to anyone authenticated is the default failure mode, and it is a data-protection incident waiting for a curious colleague.

**What this module solves:**

| Business problem | How the module addresses it |
| --- | --- |
| Onboarding requires creating a login *and* a personnel record, consistently | One `POST /api/employees/staff` does both in a transaction, with a generated code and an emailed temporary password |
| Employee IDs must be human-readable, sequential and role-distinguishable | `BS-EMP-00001` / `BS-MNG-00001` from an `IdCounter` row, allocated inside the creation transaction |
| Colleagues need a directory; nobody needs everyone's national ID | Five visibility tiers over one payload, with `COLLEAGUE` as the floor — a narrowing, not a denial |
| Finance needs bank details to pay people, but has no business knowing their blood group | The `FINANCE` tier gets employment, payroll and exit; never `personal` or `contact` |
| Employees should maintain their own contact details without a helpdesk ticket | Five self-editable fields, chosen so none of them is a payroll or legal fact |
| Self-service bank editing is a payroll-diversion vector | Bank fields are HR-only, and any bank change raises a `WARNING`-severity event visible to HR |
| Payroll fails at the last minute because someone has no salary structure | `computeBlockers` names the *operation* that will fail, on the profile page, months earlier |
| Employment contracts and IDs must be retrievable but not publicly linkable | Cloudinary `authenticated` assets, five-minute signed download URLs, never a stored URL |
| Gratuity and notice pay depend on *why* employment ended | `ExitReason` is an enum mapped to Bangladesh Labour Act sections, not free text |
| Neither HR nor Finance should be able to define a salary and pay it alone | Finance authors salary structures; HR assigns people to them. Two roles, two endpoints |

---

## Functional Requirements

### Staff account creation

| # | Requirement | Source |
| --- | --- | --- |
| FR-1 | `SUPER_ADMIN` and `HR_ADMIN` can create a staff account; no other role can | `employee.routes.ts:44-49` |
| FR-2 | Creation makes a `User` and an `Employee` in one transaction | `createStaffAccount` |
| FR-3 | The new account may only be `EMPLOYEE` or `REPORTING_MANAGER` — administrative roles are not creatable here | `createStaffAccountSchema` |
| FR-4 | Employee codes are `BS-<PREFIX>-<5 digits>`, prefix `EMP` or `MNG`, from an `IdCounter` incremented inside the transaction | `CODE_PREFIX`, `IdCounter` upsert |
| FR-5 | The `EMP` and `MNG` counters are independent | `employee.service.test.ts` |
| FR-6 | A cryptographically random temporary password is generated, hashed, and the user is flagged `mustChangePassword: true` | `generateTemporaryPassword`, `hashPassword` |
| FR-7 | The plaintext temporary password is returned **once** in the 201 response and emailed to the new hire | `CreateStaffAccountResult`, `sendStaffCredentialsEmail` |
| FR-8 | Email is lowercased so `Bob@x.com` and `bob@x.com` cannot become two accounts | `createStaffAccountSchema` |
| FR-9 | Names and designations are trimmed before the `min(1)` check, so a single space is not a valid name | `.trim().min(1)` |
| FR-10 | Department, reporting manager and shift are validated **before** the write, producing a named `400` rather than a foreign-key `500` | `createStaffAccount:54-65` |
| FR-11 | A reporting manager must actually hold the `REPORTING_MANAGER` role | `assertIsReportingManager` |
| FR-12 | A duplicate email returns `409`, not `500` | `P2002` caught **around** the transaction |
| FR-13 | Creation emits `employee.joined` inside the transaction, targeted at HR and Super Admin | `employeeJoinedEvent` |
| FR-14 | A failed credentials email does not fail the request — it is logged | `.catch()` on `sendStaffCredentialsEmail` |
| FR-15 | `actorUserId` is optional so the seed can create accounts with a null actor, which reads as "the system did it" | `createStaffAccount` signature |

### Reading — the five tiers

| # | Requirement | Source |
| --- | --- | --- |
| FR-16 | The viewer's tier resolves in order, first match wins: `SELF` → `FULL` → `FINANCE` → `MANAGER` → `COLLEAGUE` | `visibilityTierFor` |
| FR-17 | `SELF` is checked first, so a reporting manager viewing their own record gets the self view, not the narrower manager one | `visibilityTierFor:40` |
| FR-18 | `COLLEAGUE` is the floor, not a denial — every authenticated user may see every other user's work identity | `visibilityTierFor:50` |
| FR-19 | `GET /api/employees` returns every employee, each row projected at the caller's tier — one endpoint, three surfaces | `listEmployees` |
| FR-20 | `GET /api/employees/me` returns `employee: null` (not `404`) for an administrative account with no personnel record | `getMyProfile:183` |
| FR-21 | `/me` is routed **before** `/:id`, or Express matches `:id = "me"` | `employee.routes.ts:31-33` |
| FR-22 | Documents and blockers are attached only for `SELF` and `FULL` | `getEmployee:160`, `projectEmployeeForTier` |
| FR-23 | `deviceUserId` is `FULL` only — hidden even from `SELF` | `projectEmployee:187` |
| FR-24 | Every payload carries `editableFields`, from which the client renders its controls | `projectEmployee:156` |
| FR-25 | An unconfigured Cloudinary degrades an avatar to `null` rather than failing the read | `avatarUrlFor` |

### Editing

| # | Requirement | Source |
| --- | --- | --- |
| FR-26 | `SELF` may write exactly five fields: `phone`, `presentAddress`, `emergencyContact`, `maritalStatus`, `bloodGroup` | `SELF_EDITABLE_FIELDS` |
| FR-27 | `FULL` may write those five plus sixteen HR-only fields | `HR_ONLY_EDITABLE_FIELDS` |
| FR-28 | `FINANCE`, `MANAGER` and `COLLEAGUE` have an **empty** write set | `writableFieldsFor` |
| FR-29 | A forbidden field is **rejected with a 403 naming every forbidden field**, never silently dropped | `updateEmployee:57-61` |
| FR-30 | `undefined` means "leave alone"; `null` means "clear" — a PATCH cannot otherwise express removal | `updateEmployeeSchema` |
| FR-31 | An empty body is a `400 "No fields to update"`, never a no-op success | `updateEmployeeSchema.refine` |
| FR-32 | Only fields whose value actually **changed** are written and audited | `updateEmployee:72-92` |
| FR-33 | When nothing changed, the current view is returned and **no audit row is written** | `updateEmployee:94-98` |
| FR-34 | A bank-field change emits `employee.bank_changed` carrying **field names only**, never values | `employeeBankChangedEvent` |
| FR-35 | An ordinary edit (phone, address) emits no event | `updateEmployee:116` |
| FR-36 | The PATCH response shape matches `GET /:id` exactly, including documents and blockers | `projectEmployeeForTier` |
| FR-37 | An employee cannot be their own reporting manager | `assertReferencesExist:170` |
| FR-38 | A date of birth must be in the past | `assertReferencesExist:177` |
| FR-39 | A joining date cannot fall after an existing last working day | `assertReferencesExist:182` |

### Documents

| # | Requirement | Source |
| --- | --- | --- |
| FR-40 | Listing documents is self-or-HR; uploading and deleting are HR-only | `assertSelfOrHr` / `assertHrOnly` |
| FR-41 | `requireRole` runs **before** multer on the upload route, so a non-HR caller's file is never buffered | `employee.routes.ts:75-87` |
| FR-42 | Documents accept `pdf, jpg, jpeg, png`, max 15 MB, exactly one file per request | `DOCUMENT_LIMITS`, `files: 1` |
| FR-43 | The extension check takes the **last** dot, so `contract.pdf.exe` reads as `exe` | `extensionOf` |
| FR-44 | `bytes` and `format` come from Cloudinary's response, never the client's multipart headers | `uploadDocument` |
| FR-45 | The employee is verified to exist **before** the upload, so a stale id costs no upload | `uploadDocument:81` |
| FR-46 | A failed DB write after a successful upload destroys the orphaned asset | `uploadDocument` catch |
| FR-47 | Deletion destroys the Cloudinary asset **before** the row — a dangling row is recoverable, a dangling asset is invisible | `deleteDocument:150-153` |
| FR-48 | Document lookups are scoped to the employee, so another person's document id `404`s | `getDocumentUrl`, `deleteDocument` |
| FR-49 | Download URLs are signed and expire in five minutes; no URL is ever stored | `signedDocumentUrl`, `Document.publicId` |
| FR-50 | Six document types: `CONTRACT`, `NID`, `CERTIFICATE`, `OFFER_LETTER`, `RESIGNATION`, `OTHER` | `DocumentType` |

### Avatars

| # | Requirement | Source |
| --- | --- | --- |
| FR-51 | Avatar upload and clear are self-or-HR, resolved by a DB lookup in the handler — so multer must run first, unlike documents | `employee.routes.ts:91-97` |
| FR-52 | Avatars accept `jpg, jpeg, png, webp`, max 5 MB | `AVATAR_LIMITS` |
| FR-53 | `profilePicture` stores `publicId#version`, not a URL — the public id is stable per employee, so a re-upload needs the version to bust the CDN | `packAvatar` |
| FR-54 | `unpackAvatar` rejects a trailing `#` and non-integer versions rather than reading them as version 0 | `unpackAvatar:46` |
| FR-55 | Clearing destroys the asset and nulls the column; it is a no-op when there is no avatar | `clearAvatar` |

### Insights

| # | Requirement | Source |
| --- | --- | --- |
| FR-56 | Insights are available to `FULL`, `FINANCE` and `MANAGER` only — `SELF` and `COLLEAGUE` get `403` | `getEmployeeInsights:104` |
| FR-57 | `FULL` and `MANAGER` get personal series (attendance rate, late arrivals, leave days) | `getEmployeeInsights:123` |
| FR-58 | `FULL` and `FINANCE` get money series (net pay, expense claims) | `getEmployeeInsights:137` |
| FR-59 | Team series (team size, leave decisions) appear only when the subject has subordinates | `getEmployeeInsights:129` |
| FR-60 | The window is the last six months, on one shared axis | `INSIGHTS_MONTHS` |
| FR-61 | A month before the employee joined, or before `ATTENDANCE_GO_LIVE`, renders **blank** — never zero | `toBars`, `measured` |
| FR-62 | Insights are a separate endpoint from `GET /:id`, so cheap reads do not pay for five aggregations | `employee.routes.ts:39-42` |

### Salary structure and exit

| # | Requirement | Source |
| --- | --- | --- |
| FR-63 | HR assigns an employee to a salary structure; Finance authors the structures | `setSalaryStructure`, `payroll.routes` |
| FR-64 | `salaryStructureId: null` un-assigns, and must be sent explicitly — an omitted key is a `400` | `setSalaryStructureSchema` |
| FR-65 | An **inactive** structure cannot be assigned (`409`) | `setSalaryStructure:242` |
| FR-66 | Assignment is **not** month-locked: a payslip is a frozen snapshot, so a paid month is undisturbed | `setSalaryStructure` doc comment |
| FR-67 | Exit details require a last working day and an `ExitReason`; the note is optional (≤ 1000 chars) | `exitDetailsBody` |
| FR-68 | The last working day cannot precede the joining date | `setExitDetails:278` |
| FR-69 | Exit details are refused when the month's payroll is locked | `assertMonthNotLocked` |
| FR-70 | Exit details are frozen once a settlement is `APPROVED` or `PAID` (`409`) | `setExitDetails:287` |
| FR-71 | `employmentStatus` is **derived** from the reason: §20/§22/§23/§26 → `TERMINATED`, everything else → `RESIGNED` | `setExitDetails:298` |
| FR-72 | Exit emits `employee.exited` carrying the reason but never a settlement figure | `employeeExitedEvent` |

### Blockers

| # | Requirement | Source |
| --- | --- | --- |
| FR-73 | Blockers name the **operation** that will fail, not the empty field | `employee.blockers.ts` header |
| FR-74 | Six blockers: no salary structure, no bank account number, no bank routing number, no contract on file, no national ID (field *or* NID scan), no emergency contact | `computeBlockers` |
| FR-75 | A field whose absence stops nothing (e.g. blood group) never produces a blocker | `computeBlockers` |
| FR-76 | Either a typed `nationalId` or an uploaded `NID` document satisfies the identity requirement | `computeBlockers:54` |

---

## User Flow

### A. HR — onboarding a new hire

1. Opens **Employees** (`/hr/employees`). Three stat tiles head the page: **Headcount**, **New this month**, and **No salary structure** — the last promoted over a department count because it is the number that decides whether next month's payroll can run at all.
2. Clicks **Add employee**. A dialog asks for full name, email, role (Employee / Reporting Manager), designation, department, reporting manager (optional), shift, employment type and joining date.
3. The shift picker notes *"Leave unset to use the General shift"* — stated rather than left to a silent fallback, because an unassigned shift is judged against General's window, which is wrong for night staff.
4. The manager picker lists only **active** employees. It cannot narrow further to actual reporting managers because `EmployeeView` carries no role; the server rejects a bad choice with a named `400`.
5. On submit, a second dialog confirms: *"Aisha Rahman (aisha@…) has been created as **BS-EMP-00042**"*, with the temporary password in a monospace box, a **Copy password** button, and the note that it is shown once and has also been emailed (or logged to the server console in dev).
6. The new hire receives *"Your PeopleCore account is ready"* with their employee ID and temporary password, and is forced to change it on first login.

### B. HR — completing a personnel file

1. From the directory, clicks **View profile** on a row.
2. The detail page opens with the **profile header** (avatar, name, designation) and, above the cards, an amber list of **blockers**: *"Payroll runs cannot process this employee"*, *"No signed contract is on file"*.
3. Seven charts render below: attendance rate, late arrivals, leave days, net pay, expense claims, and — if this person manages anyone — team size and leave decisions.
4. Cards follow: **Personal**, **Contact**, **Employment**, **Payroll**, **Exit** (when they have left), **Leave balance**, **Asset holdings**, **Documents**. Each card shows an **Edit** control if and only if it contains at least one field this caller may write.
5. Editing is **per card**, not one page-wide form: a single form over twenty fields is a form people abandon, and a scoped PATCH means the audit records a coherent change ("bank details updated") rather than a diff of the whole page.
6. In **Documents**, HR picks a type, drops a PDF, and uploads. Required slots (`CONTRACT`, `NID`) are called out. Clicking an existing document fetches a five-minute signed URL and opens it.
7. **Assign salary structure** opens a picker of the bands Finance authored. Assigning clears the payroll blocker.

### C. Employee — My Profile

1. Opens **My Profile** (`/employee/profile`).
2. Sees every group except `deviceUserId` — personal, contact, employment, payroll (their own bank details), documents.
3. **Edit my details** offers exactly five fields: phone, present address, emergency contact, marital status, blood group. Nothing else is editable, and the UI does not need to know why — the server sent `editableFields`.
4. The documents card is **read-only** here: `My Profile` passes neither `canManage` nor `onChanged`, so the component renders no upload or delete controls. The component itself takes no role.
5. They can set or clear their own avatar.
6. An administrative account (Super Admin, HR, Finance) with no personnel record sees an **account-only card** instead — email, role, password state — rather than a 404.

### D. Employee — the colleague directory

1. Opens **Directory** (`/employee/directory`).
2. Sees every colleague's **work identity only**: name, designation, department, reporting manager, email, phone, avatar. No personal group, no employment group, no payroll group — those keys are absent from the payload, not blanked out.
3. Clicking a colleague opens a contact dialog. Looking someone up in the directory is almost always the step before contacting them.

### E. Finance — the payroll-scoped directory

1. Opens `/finance/employees`. Same page component as HR's, same endpoint.
2. Rows show salary structure and currency; the **Assign / Change** action is absent because `editableFields` came back empty. The component learns nothing about Finance.
3. Opening a profile shows employment, payroll and exit — never personal or contact. Insights show the two money charts and nothing else.

### F. Manager — a direct report

1. A manager has no `/manager/employees` route. They reach a report's record through Leave and Attendance, which resolve the same tier via `visibilityTierFor`.
2. At `MANAGER` tier they see work identity and employment, plus the personal insight charts — but no payroll group, no personal group, and no national ID.

### G. HR — recording an exit

1. On the profile, clicks **Record exit** (shown only while `employee.exit` is null).
2. Supplies last working day, an `ExitReason` from the eight Labour Act options, and an optional note — *"60 days' notice waived by mutual agreement"* is exactly what a settlement dispute turns on.
3. The server derives `employmentStatus` from the reason, writes an audit row, and emits `employee.exited`.
4. From that point the attendance grid clips the person at their last working day, and Settlement can compute gratuity and notice pay from the recorded reason.

---

## System Flow

### Staff account creation

```text
POST /api/employees/staff
  → requireAuth → requireRole(SUPER_ADMIN, HR_ADMIN)
  → createStaffAccountSchema.safeParse
        failure → 400 with the FIRST Zod message, not a generic string
  → normalise: email.toLowerCase(), fullName.trim(), designation.trim()
  → pre-flight reference checks (each a named 400, never a FK 500):
        department exists
        reportingManagerId (if given) exists AND holds REPORTING_MANAGER
        shiftId (if given) exists
  → generateTemporaryPassword()  →  hashPassword()
  → TRANSACTION
        IdCounter.upsert({ id: "EMP" | "MNG", value: +1 })
        code = `BS-${prefix}-${value.padStart(5,"0")}`
        User.create   { email, passwordHash, role, mustChangePassword: true }
        Employee.create { userId, employeeCode: code, … }
        emitEvent(employee.joined)
    COMMIT
        P2002 caught AROUND the transaction → 409 duplicate email
        (catching inside would continue on a dead transaction)
  → sendStaffCredentialsEmail(...).catch(log)      ← outside the transaction
  → 201 { employeeCode, temporaryPassword, fullName, email }
```

### Reading an employee

```text
GET /api/employees/:id
  → requireAuth   (no requireRole — the tier decides, not the role alone)
  → Employee.findUnique with EMPLOYEE_INCLUDE
        (department, reportingManager, shift, salaryStructure, user.email)
  → viewerEmployeeId = employeeIdForUser(viewer.sub)
        needed because "is this my report" compares two EMPLOYEE ids
        while the JWT carries only a USER id
  → tier = visibilityTierFor(viewer, employee, viewerEmployeeId)
  → if tier is SELF or FULL:
        documents = listDocuments(id)
        blockers  = computeBlockers(employee, documentTypes)
  → projectEmployee(employee, tier, documents?, blockers?)
        work        always
        personal    SELF | FULL
        contact     SELF | FULL
        employment  everything except COLLEAGUE   (deviceUserId: FULL only)
        payroll     SELF | FULL | FINANCE
        exit        SELF | FULL | FINANCE
        editableFields = [...writableFieldsFor(tier)]
  → 200 EmployeeView
```

### Editing an employee

```text
PATCH /api/employees/:id
  → updateEmployeeSchema.safeParse   (empty body → 400 "No fields to update")
  → load existing, resolve tier
  → allowed = writableFieldsFor(tier)
    forbidden = keys(body) - allowed
        forbidden.length > 0 → 403 "You cannot change: a, b, c"
        REJECT, never drop — a silent drop returns 200 for a change that
        did not happen
  → assertReferencesExist:
        departmentId exists · shiftId exists
        reportingManagerId ≠ self, and holds REPORTING_MANAGER
        dateOfBirth in the past
        joiningDate ≤ existing lastWorkingDay
  → diff loop: skip any key whose value equals the stored one
        (dates compared by getTime(), not identity)
  → no changes at all → return the current view, write NO audit row
  → TRANSACTION
        Employee.update(changed fields only)
        writeAudit { entity: EMPLOYEE_PROFILE, before, after }   ← changed keys only
        if any of bankAccountNumber/bankName/bankRoutingNumber changed:
            emitEvent(employee.bank_changed)   ← field NAMES only
    COMMIT
  → 200 EmployeeView, projected at the same tier and shape as GET
```

### Document upload

```text
POST /api/employees/:id/documents        (multipart)
  → requireAuth → requireRole(SUPER_ADMIN, HR_ADMIN)   ← BEFORE multer
  → documentUpload (multer, memoryStorage, 15 MB, files: 1, extension filter)
        MulterError translated: LIMIT_FILE_SIZE → 413 naming the ceiling
  → assertHrOnly (defence in depth)
  → documentTypeSchema.safeParse(req.body.type)
  → Employee exists?  no → 404, and NO upload was spent
  → uploadBuffer(file.buffer, documentPublicId(employeeId))     → Cloudinary
  → TRANSACTION
        Document.create { publicId, fileName, bytes, format, uploadedBy }
                        ↑ bytes/format from Cloudinary, never the client
        writeAudit { entity: EMPLOYEE_DOCUMENT, action: CREATE }
    COMMIT
        on failure → destroyAsset(publicId)   ← compensating cleanup
  → 201 DocumentItem
```

### Document download and deletion

```text
GET /api/employees/:id/documents/:docId/url
  → assertSelfOrHr
  → Document.findFirst({ id: docId, employeeId: id })    ← scoped, so another
                                                            person's id 404s
  → cloudinary private_download_url, expires_at = now + 5 min
  → 200 { url, expiresAt }

DELETE /api/employees/:id/documents/:docId
  → assertHrOnly
  → destroyAsset(publicId)        ← asset FIRST
  → TRANSACTION { Document.delete; writeAudit(DELETE) }
  → 204
```

### Exit details

```text
PATCH /api/employees/:id/exit
  → requireRole(SUPER_ADMIN, HR_ADMIN)
  → exitDetailsBody.parse
  → lastWorkingDay ≥ joiningDate                        else 400
  → assertMonthNotLocked(lastWorkingDay)                else 409
  → no APPROVED/PAID settlement exists                  else 409
  → employmentStatus = TERMINATION|DISMISSAL|DISCHARGE|RETRENCHMENT
                         ? TERMINATED : RESIGNED
  → TRANSACTION
        Employee.update { lastWorkingDay, exitReason, exitNote, employmentStatus }
        writeAudit { entity: EMPLOYEE_EXIT }
        emitEvent(employee.exited)
    COMMIT
```

---

## Features

### 1. Staff account creation

The only path that creates a login and a personnel record together. Three details are load-bearing:

**Code generation inside the transaction.** The `IdCounter` upsert, the `User.create` and the `Employee.create` are one atomic unit. A crash between them cannot burn a code or leave a user with no employee row.

**The `P2002` catch sits around the transaction, not inside it.** A unique violation on `User.email` aborts the transaction; catching inside would try to continue on a dead one. This is why the `try` wraps `prisma.$transaction(...)` rather than living in the callback.

**The credentials email is outside the transaction and its failure is swallowed.** A mail-server outage must not roll back a created employee. The temporary password is also returned in the response body, so HR can read it out over the phone if the email never lands.

`actorUserId` is optional, so the seed can create accounts with a null actor — which on the resulting event reads as "the system did it", and for a seeded account that is true.

### 2. Tiered visibility

The read matrix in full:

| Group | SELF | FULL | FINANCE | MANAGER | COLLEAGUE |
| --- | :-: | :-: | :-: | :-: | :-: |
| `work` (name, designation, department, manager, email, phone, avatar) | ✅ | ✅ | ✅ | ✅ | ✅ |
| `personal` (DOB, gender, **nationalId**, blood group, marital status) | ✅ | ✅ | ❌ | ❌ | ❌ |
| `contact` (present address, permanent address, emergency contact) | ✅ | ✅ | ❌ | ❌ | ❌ |
| `employment` (code, type, status, joining date, office, shift) | ✅ | ✅ | ✅ | ✅ | ❌ |
| `employment.deviceUserId` | ❌ | ✅ | ❌ | ❌ | ❌ |
| `payroll` (salary structure, **bank details**) | ✅ | ✅ | ✅ | ❌ | ❌ |
| `exit` (last working day, reason, note) | ✅ | ✅ | ✅ | ❌ | ❌ |
| `documents` | ✅ | ✅ | ❌ | ❌ | ❌ |
| `blockers` | ✅ | ✅ | ❌ | ❌ | ❌ |
| `editableFields` | 8 fields | 21 fields | `[]` | `[]` | `[]` |

Three deliberate choices in that table:

- **`nationalId` never leaves `SELF`/`FULL`.** A dedicated test asserts it does not leak to Finance, a manager, or a colleague.
- **`deviceUserId` is hidden even from `SELF`.** It is a biometric enrolment id the employee cannot act on, and showing it invites support tickets about a number that means nothing to them.
- **Blockers are `SELF`/`FULL` only.** A blocker names an operational gap and is HR's work queue; it is not information Finance or a manager acts on.

`COLLEAGUE` being the floor rather than a `403` is what makes one endpoint serve three surfaces. `getEmployee` never refuses a colleague — it narrows.

### 3. Field-level editing

The write matrix is deliberately much smaller than the read matrix, and the omissions carry reasoning:

**`permanentAddress`, `dateOfBirth` and `gender` moved from HR-only to self-editable on 2026-09-02/03.** All three were originally excluded on document-proof reasoning that the user decided did not need to apply — the same reasoning that had kept `permanentAddress` HR-only now also released the other two. Nothing downstream treats any of them as contract data: payroll does not read them and nothing posts them to accounting.

**`nationalId` never becomes self-editable, and goes through a request instead.** Unlike the other three, the user asked for HR approval to stay in the loop here: an employee calls `POST /api/employees/national-id-requests` with a `newValue`, which creates an `EmployeeChangeRequest` (`field: NATIONAL_ID`, `status: PENDING`) rather than writing the column. The live value is untouched until HR approves it.

- A second submission while one is still `PENDING` supersedes it — cancels the old row, creates a new one — rather than queueing. There is at most one live request per employee for this field.
- The employee may cancel their own pending request (`PATCH .../:id/cancel`). HR may decide any pending request (`.../approve`, `.../reject`) — `HR_ADMIN`/`SUPER_ADMIN` only. A rejection requires a note, matching leave and expense.
- Approving writes `Employee.nationalId` and the request's `status` in the same transaction. HR is told a request exists via the activity feed (`employee.national_id_change_requested`, `WARNING`, targeted at `HR_ADMIN`/`SUPER_ADMIN` — the same shape as `employee.bank_changed`), not a dedicated queue page. The employee is emailed the outcome either way.
- **`nationalId` stays in the HR-only write list below** — HR can still correct it directly in one step, unchanged. The request/approve path is additive, not a replacement. Known gap: a direct HR edit while a request is `PENDING` does not auto-resolve that request; it is decided separately.

**Bank fields are not self-editable.** Self-service bank editing is the classic payroll-diversion vector: a compromised login redirects that person's salary and the change looks legitimate because it came from the right account. HR makes the change, and `employee.bank_changed` puts it in front of HR at `WARNING` severity — carrying **field names only**, because an account number does not belong in an activity feed.

**Reject, never drop.** A field the caller may not write produces a `403` naming *every* forbidden field. A silent drop would return `200` and show the user a success message for a change that did not happen.

**The diff is real.** A field submitted with its existing value is not a change. Recording it would make the audit answer "what was sent" rather than "what changed", and a PATCH that alters nothing writes no audit row at all.

### 4. Document vault

Backed by Cloudinary `authenticated` assets. `Document.publicId` stores an asset id, never a URL — delivery URLs are signed per request and expire after five minutes, so a stored URL would be a dead link.

`signedDocumentUrl` deliberately uses the private-download API rather than `generate_auth_token`: token-based delivery authentication is gated to Cloudinary's higher plans, and building the document vault on it would make the feature stop working on a plan change.

Two ordering rules, stated as invariants in the code:

- **Upload:** persist after upload, and destroy the asset if the persist fails.
- **Delete:** destroy the asset *before* the row.

Both follow the same principle — *a dangling row is recoverable, a dangling asset is invisible* (and billable).

The authorisation split between the document and avatar routes is worth understanding, because it looks inconsistent and is not:

| | Document upload | Avatar upload |
| --- | --- | --- |
| Rule | HR-only | Self-or-HR |
| Resolvable from the JWT alone? | Yes | No — needs a DB lookup |
| So `requireRole` can run… | **before** multer | not at all |
| Consequence | A non-HR caller's file is never buffered | Every caller's file is buffered, then the handler decides |

### 5. Avatars

`profilePicture` stores `publicId#version`. The version is necessary because the avatar public id is **stable per employee**: a re-upload replaces the asset behind an unchanged URL and a CDN keeps serving the old image, so changing your photo appears to do nothing. Packing the version into the same column avoids a migration for a second one.

`unpackAvatar` is defensive about the format: `Number("")` is `0`, which is finite, so a trailing `#` with nothing after it must not be read as a real version 0.

An unconfigured Cloudinary degrades an avatar to initials rather than failing every employee read — `avatarUrlFor` returns `null` when `isMediaConfigured()` is false.

### 6. Profile insights

Five to seven series over the last six months, all computed from **dated rows that already exist**: `Attendance.date`, `LeaveRequest.startDate/endDate`, `PayrollRun.month/year`, `ExpenseClaim.expenseDate`. Nothing is interpolated, smoothed or back-filled.

The rule that shapes the whole file: **a month before the subject joined, or before `ATTENDANCE_GO_LIVE`, is *no data* — not zero.** It renders as a zero-height bar with an empty display. Within the measured window a genuine zero does render as "0". Collapsing the two would give a new hire a flawless six-month attendance record on their first day.

Per-series notes:

| Series | Tier | Source | Detail |
| --- | --- | --- | --- |
| Attendance rate | FULL, MANAGER | `buildDayGrid` + `summariseDays` | One grid over the whole window, sliced per month — `getMonthlySummary` is not reused because it builds a role-scoped roster |
| Late arrivals | FULL, MANAGER | `Attendance` where `isLate` | A measured zero shows "0" — nobody was late is a real and welcome fact |
| Leave days taken | FULL, MANAGER | `LeaveRequest` + `countChargedDays` | Clipped to the month; a session only applies at the request's own edge, so a clipped interior edge is a whole day |
| Net pay | FULL, FINANCE | `Payslip` on `APPROVED`/`DISBURSED` runs | Empty, not "৳0" — zero would claim payroll ran and came to nothing |
| Expense claims | FULL, FINANCE | `ExpenseClaim` on `APPROVED`/`REIMBURSED` | A USD claim with no FX rate counts at face value rather than being dropped, because dropping understates the month silently |
| Team size | FULL, MANAGER (with reports) | subordinates' joining / last working day | Month-end headcount from `lastWorkingDay`, not `employmentStatus` — the latter is current-state and would report a leaver as absent from months they worked |
| Leave decisions | FULL, MANAGER (with reports) | `LeaveRequest.approvedBy` | Queried on the subject's **User** id, not employee id — the employee id would produce a plausible always-empty chart |

### 7. Salary-structure assignment

**Finance defines structures; HR assigns people to them.** This split is the reason the endpoint lives in the employee module rather than payroll: neither role can invent a salary and pay it alone. HR may only choose from bands Finance authored, and Finance cannot decide who sits in which band.

An **inactive** structure is one Finance has retired; assigning to it would pay a band that is no longer authorised, so it is a `409`.

There is deliberately **no month lock** here. Reassigning does not disturb a paid month: a payslip is a frozen snapshot holding its own figures, not a reference to the structure, so June stays exactly as June was paid and the change lands on the next run.

### 8. Exit details

`ExitReason` is an enum mapped to Bangladesh Labour Act sections, not free text, because gratuity and notice-pay eligibility both depend on why employment ended and a calculation driven by free text is a number somebody typed:

| Reason | Section | Derived `employmentStatus` |
| --- | --- | --- |
| `RESIGNATION` | §27 — the worker gives notice | `RESIGNED` |
| `RETIREMENT` | §28 | `RESIGNED` |
| `TERMINATION` | §26 — employer terminates with notice, no misconduct | `TERMINATED` |
| `DISMISSAL` | §23 — misconduct | `TERMINATED` |
| `DISCHARGE` | §22 — ill health or incapacity | `TERMINATED` |
| `RETRENCHMENT` | §20 — redundancy | `TERMINATED` |
| `CONTRACT_END` | fixed-term expiry | `RESIGNED` |
| `DEATH` | — | `RESIGNED` |

`exitNote` holds the sentence the enum cannot — "60 days' notice waived by mutual agreement" is exactly what a settlement dispute turns on.

Three guards protect the money: the last working day cannot precede the joining date, the month must not be payroll-locked, and the details freeze entirely once a settlement is `APPROVED` or `PAID`, because at that point those fields *are* the money.

### 9. Operational blockers

Named blockers, not a completeness percentage. The `blocks` string names the **operation** rather than the field, because *"salaryStructureId is empty"* is scrolled past and *"payroll will refuse to process this person"* is fixed the same day.

| Missing | Blocks |
| --- | --- |
| `salaryStructureId` | "Payroll runs cannot process this employee" |
| `bankAccountNumber` | "The BEFTN bank file will skip this employee" |
| `bankRoutingNumber` | "The BEFTN bank file will skip this employee" |
| `CONTRACT` document | "No signed contract is on file" |
| `nationalId` **and** no `NID` document | "No national ID on record" |
| `emergencyContact` | "No emergency contact on record" |

The account number and routing number are reported separately because a person can have one without the other, and the bank export refuses to emit for anyone missing the routing number rather than producing a file the bank rejects wholesale.

---

## User Roles & Permissions

| Capability | EMPLOYEE | REPORTING_MANAGER | HR_ADMIN | SUPER_ADMIN | FINANCE_OFFICER |
| --- | :-: | :-: | :-: | :-: | :-: |
| Create a staff account | ❌ | ❌ | ✅ | ✅ | ❌ |
| List employees | ✅ (colleague tier) | ✅ (manager tier for reports) | ✅ Full | ✅ Full | ✅ Finance tier |
| View own profile (`/me`) | ✅ | ✅ | ✅ (account-only) | ✅ (account-only) | ✅ (account-only) |
| View another employee | Colleague tier | Manager tier for reports, else colleague | ✅ Full | ✅ Full | ✅ Finance tier |
| Edit own 5 self-fields | ✅ | ✅ | ✅ (if they have a record) | ✅ (if they have a record) | ✅ (if they have a record) |
| Edit anyone's HR-only fields | ❌ | ❌ | ✅ | ✅ | ❌ |
| View insights | ❌ (403 on self) | ✅ own reports (people series) | ✅ All series | ✅ All series | ✅ Money series |
| List documents | Own only | ❌ (403) | ✅ | ✅ | ❌ (403) |
| Upload / delete documents | ❌ | ❌ | ✅ | ✅ | ❌ |
| Get a signed document URL | Own only | ❌ | ✅ | ✅ | ❌ |
| Set / clear avatar | Own only | Own only | ✅ Anyone | ✅ Anyone | Own only |
| Assign a salary structure | ❌ | ❌ | ✅ | ✅ | ❌ |
| Record exit details | ❌ | ❌ | ✅ | ✅ | ❌ |

Enforcement notes:

- **Most routes carry `requireAuth` only.** What a caller may do depends on the *relationship* between them and the subject, not on role alone, so the decision lives in `visibilityTierFor` rather than in route middleware.
- **`SELF` beats every other tier**, so a manager viewing their own record gets the self view.
- **A manager's tier applies only to their own direct reports.** A different manager, or a manager whose subject reports to nobody, resolves to `COLLEAGUE`.
- **Finance has an empty write set.** The salary-structure endpoint is separately role-gated to HR — Finance cannot assign, only author.
- **Insights refuse `SELF`.** An employee cannot pull their own six-month charts; this is the one place where `SELF` is narrower than `MANAGER`.
- **Administrative accounts have no `Employee` row.** `/me` returns `employee: null`, which the client renders as an account-only card.

---

## Inputs

### Create staff account (`POST /api/employees/staff`)

| Field | Required | Format / bounds |
| --- | :-: | --- |
| `fullName` | ✅ | trimmed, 1–200 chars |
| `email` | ✅ | valid email, lowercased |
| `role` | ✅ | `EMPLOYEE` \| `REPORTING_MANAGER` |
| `designation` | ✅ | trimmed, 1–200 chars |
| `departmentId` | ✅ | non-empty string; must exist |
| `employmentType` | ✅ | `FULL_TIME` \| `PART_TIME` \| `CONTRACT` \| `INTERN` |
| `joiningDate` | ✅ | `YYYY-MM-DD`, must be a real calendar date |
| `reportingManagerId` | ❌ | must exist and hold `REPORTING_MANAGER` |
| `shiftId` | ❌ | must exist; unset falls back to the `General` shift |

### Update employee (`PATCH /api/employees/:id`)

Every field optional; at least one required. `undefined` = leave alone, `null` = clear.

**Self-editable:** `phone` (≤32), `presentAddress` (≤500), `permanentAddress` (≤500), `dateOfBirth` (`YYYY-MM-DD`, nullable), `gender` (≤40), `emergencyContact` (≤300), `maritalStatus` (≤40), `bloodGroup` (≤10).

**HR-only:** `fullName` (1–200), `nationalId` (≤50), `designation` (1–200), `departmentId`, `reportingManagerId` (nullable), `employmentType`, `joiningDate`, `officeLocation` (≤200), `shiftId` (nullable), `deviceUserId` (≤50), `bankAccountNumber` (≤50), `bankName` (≤200), `bankRoutingNumber` (≤20).

**National ID, self-service (`POST /api/employees/national-id-requests`):** `newValue` (1–50). Not part of the PATCH body above — see the "Field-level editing" section.

### Other write endpoints

| Endpoint | Input |
| --- | --- |
| `PATCH /:id/salary-structure` | `{ salaryStructureId: string \| null }` — the key is mandatory even when null |
| `PATCH /:id/exit` | `{ lastWorkingDay: YYYY-MM-DD, exitReason: ExitReason, exitNote?: ≤1000 }` |
| `POST /:id/documents` | multipart: `file` (pdf/jpg/jpeg/png, ≤15 MB, exactly one) + `type` text field |
| `PATCH /:id/avatar` | multipart: `file` (jpg/jpeg/png/webp, ≤5 MB, exactly one) |

### Configuration

| Variable | Purpose | Behaviour when unset |
| --- | --- | --- |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` | Document and avatar storage | Uploads `503`; avatars degrade to `null` rather than failing reads |
| `SMTP_HOST` | Credentials email | Logged to the server console instead of sent |
| `ATTENDANCE_GO_LIVE` | Floor for insight measurability | Required — no default |

---

## Outputs

### `EmployeeView`

The projected record. Every group key is optional **structurally**, so a component reading a group its tier never had fails `tsc` rather than crashing at runtime.

```text
{
  id,
  work:        { fullName, designation, department{id,name},
                 reportingManager{id,fullName}|null, email, phone, avatarUrl },
  personal?:   { dateOfBirth, gender, nationalId, bloodGroup, maritalStatus },
  contact?:    { presentAddress, permanentAddress, emergencyContact },
  employment?: { employeeCode, employmentType, employmentStatus, joiningDate,
                 officeLocation, shift{id,name}|null, deviceUserId? },
  payroll?:    { salaryStructure{id,name,currency}|null,
                 bankAccountNumber, bankName, bankRoutingNumber },
  exit?:       { lastWorkingDay, exitReason, exitNote } | null,
  documents?:  DocumentItem[],
  blockers?:   [{ field, blocks }],
  editableFields: string[]
}
```

### `CreateStaffAccountResult`

`{ employeeCode, temporaryPassword, fullName, email }` — the plaintext password appears here **once** and nowhere else afterwards.

### `MyProfileResponse`

`{ account: { email, role, mustChangePassword }, employee: EmployeeView | null }`.

### `DocumentItem`

`{ id, type, fileName, bytes, format, uploadedAt }`. `bytes` and `format` are Cloudinary's, not the client's.

### `SignedDocumentUrl`

`{ url, expiresAt }` — a five-minute private download URL.

### `EmployeeInsights`

`{ months: string[], personal?: {…}, money?: {…}, team?: {…} }`, each series an array of `{ label, display, height }`. An unmeasured month has `display: ""` and `height: 0`.

### Side-effect outputs

| Output | When |
| --- | --- |
| `AuditLog` `EMPLOYEE_PROFILE` `UPDATE` | Any field change, avatar upload, avatar clear |
| `AuditLog` `EMPLOYEE_SALARY_STRUCTURE` `UPDATE` | Structure assigned or un-assigned (by **name**, not id) |
| `AuditLog` `EMPLOYEE_EXIT` `UPDATE` | Exit details recorded |
| `AuditLog` `EMPLOYEE_DOCUMENT` `CREATE`/`DELETE` | Document uploaded or deleted |
| Event `employee.joined` (SUCCESS) | Account created |
| Event `employee.bank_changed` (WARNING) | Any bank field changed — **field names only** |
| Event `employee.exited` (WARNING) | Exit recorded — reason and last day, never a figure |
| Email "Your PeopleCore account is ready" | Account created |

---

## Validation Rules

### Schema-level (Zod)

| Rule | Detail |
| --- | --- |
| Dates | `^\d{4}-\d{2}-\d{2}$` **plus** a round-trip refine that rejects `2026-02-30`. `z.string().min(1)` previously accepted "banana", which reached `new Date()`, produced `Invalid Date`, and surfaced as a Prisma 500 |
| Trim before length | `.trim().min(1)` — otherwise a single space is a valid name |
| Email | Valid format, `.toLowerCase()` |
| Enums | `role`, `employmentType`, `exitReason`, document `type` are closed sets |
| Nullable vs. absent | `nullableText()` yields `string \| null \| undefined`: `undefined` = leave alone, `null` = clear |
| Non-empty update | `updateEmployeeSchema.refine(keys.length > 0)` → `"No fields to update"` |
| Explicit un-assign | `setSalaryStructureSchema` requires the key even when null |
| Field lengths | Per the table in [Inputs](#inputs) |

Both `createStaffAccountHandler` and `updateEmployeeHandler` surface **the first Zod message** rather than a generic string, because collapsing "that date does not exist", "whitespace-only name" and "malformed date" into one opaque error leaves the form with nothing to point the user at.

### Business-level

| Rule | Enforcement | Failure |
| --- | --- | --- |
| Department must exist | `createStaffAccount`, `assertReferencesExist` | `400` |
| Shift must exist | both paths | `400` |
| A reporting manager must hold `REPORTING_MANAGER` | `assertIsReportingManager` — shared by creation and editing, so a reporting line means the same thing however it was set | `400` |
| An employee cannot report to themselves | `assertReferencesExist` (creation cannot check this — the subject has no id yet) | `400` |
| Email must be unique | DB unique + `P2002` | `409` |
| Date of birth in the past | `assertReferencesExist` | `400` |
| Joining date ≤ last working day | `assertReferencesExist` | `409` |
| Last working day ≥ joining date | `setExitDetails` | `400` |
| Only writable fields may be written | `writableFieldsFor` | `403` naming every field |
| Salary structure must exist and be active | `setSalaryStructure` | `404` / `409` |
| Exit month must not be payroll-locked | `assertMonthNotLocked` | `409` |
| Exit frozen after settlement approval | `setExitDetails` | `409` |
| Documents: self-or-HR to read, HR to write | `assertSelfOrHr` / `assertHrOnly` | `403` |
| Document belongs to this employee | scoped `findFirst` | `404` |
| Insights require FULL / FINANCE / MANAGER | `getEmployeeInsights` | `403` |
| File type and size | multer `fileFilter` + `limits` | `400` / `413` |
| Exactly one file | `files: 1` | `400` |

### Client-side

- The create form requires name, email, designation, department and joining date before submitting (`"All fields are required."`).
- The manager picker offers only `ACTIVE` employees — offering someone who has left produces a manager the new hire reports to on paper and nowhere in practice.
- Edit dialogs render only fields present in `editableFields`; a card's Edit control is hidden when the tier can write none of its fields.
- `FileUpload` enforces `DOCUMENT_ACCEPT` / `AVATAR_ACCEPT` and the byte ceilings client-side; the server re-checks.

---

## Dependencies

### Modules this one depends on

| Dependency | Used for |
| --- | --- |
| **Auth** | `requireAuth`, `requireRole`, `AccessTokenPayload`, `hashPassword`, `generateTemporaryPassword`, `sendStaffCredentialsEmail` |
| **Media** | `uploadBuffer`, `destroyAsset`, `signedAvatarUrl`, `signedDocumentUrl`, `avatarPublicId`, `documentPublicId`, `isMediaConfigured`, and the multer middleware `avatarUpload` / `documentUpload` |
| **Event** | `emitEvent` for the three employee events |
| **Department** | `departmentId` must resolve |
| **Attendance** | `buildDayGrid`, `summariseDays`, `goLiveDate` for the attendance-rate series; `Shift` for `shiftId` |
| **Leave** | `countChargedDays` for the leave-days series |
| **Payroll** | `SalaryStructure` for assignment; `Payslip` for the net-pay series |
| **Settlement** | `exitDetailsBody` validator is imported *from* settlement; settlement status gates exit edits |
| **Expense** | `ExpenseClaim` for the expense series |
| **Dashboard** | `MONTH_LABELS`, `lastMonths`, `scale`, `bdt`, `ChartBar` |
| `utils/audit` | `writeAudit` over the polymorphic `AuditLog` |
| `utils/month-lock` | `assertMonthNotLocked` on exit edits |

### Modules that depend on this one

| Consumer | What it uses |
| --- | --- |
| **Leave** (`leave.service.ts:10-11,284`) | `visibilityTierFor` + `employeeIdForUser` — leave authorisation is the *same relationship* the employee access matrix already resolves |
| **Attendance** | `Employee.joiningDate`, `lastWorkingDay`, `employmentStatus`, `shiftId`, `reportingManagerId` — the day grid's tracking window and the approver rule |
| **Payroll** | `Employee.salaryStructureId` (preflight blocker 3), bank fields (BEFTN export) |
| **Settlement** | `lastWorkingDay`, `exitReason`, `joiningDate` — gratuity and notice pay |
| **Asset** | `AssetAssignment` / `AssetRequest` per employee; the holdings card on the profile |
| **Expense** | Claims per employee |
| **Dashboard** | Headcount, attrition, new joiners |
| **Announcement / Event** | `subjectEmployeeId` resolution and department audiences |

### Database entities

| Table / enum | Role |
| --- | --- |
| `Employee` | The record. ~30 columns across work identity, personal, contact, employment, banking, and exit. `userId` and `employeeCode` unique; `deviceUserId` unique nullable; self-relation `ManagerRelation` for the reporting line |
| `User` | The login. 1:1 with `Employee` via `userId`; carries `role` and `mustChangePassword` |
| `IdCounter` | Two rows, `"EMP"` and `"MNG"`, backing sequential code generation |
| `Department` | FK target; `name` unique |
| `Document` | Cloudinary-backed file rows. `publicId` unique, index `(employeeId, uploadedAt)` |
| `Shift` | Optional FK; null falls back to `General` |
| `SalaryStructure` | Optional FK, assigned by HR |
| `Settlement` | Read to freeze exit details |
| `EmploymentType` enum | `FULL_TIME` \| `PART_TIME` \| `CONTRACT` \| `INTERN` |
| `EmploymentStatus` enum | `ACTIVE` \| `ON_LEAVE` \| `RESIGNED` \| `TERMINATED` — derived on exit, never set directly |
| `ExitReason` enum | Eight Labour Act reasons |
| `DocumentType` enum | Six types |
| `AuditLog` | Four entity kinds written by this module |

Migrations: `20260727104524_init` (Employee, Document, IdCounter, Department, enums) · `20260729131623_attendance_management` (`deviceUserId`, `shiftId` FK) · `20260730120000_payroll_management` (`salaryStructureId`) · `20260801123706_event_log_and_announcements` · `20260803105918_document_cloudinary` (replaced `fileUrl` with `publicId`/`bytes`/`format`/`fileName`/`uploadedBy`; added the `DocumentType` enum) · `20260804141016_asset_management`.

### External integrations

- **Cloudinary** — documents and avatars, `authenticated` delivery type. Isolated to `media.provider.ts`, the only file importing the SDK.
- **SMTP** — optional. Unset `SMTP_HOST` logs credentials to the console.

### API endpoints

All mounted at `/api/employees` ([app.ts:44](../../server/src/app.ts#L44)). All require authentication.

| Method | Path | Role gate | Success | Purpose |
| --- | --- | --- | --- | --- |
| `GET` | `/` | *any authed* (projected per tier) | `200` | Directory — serves HR, Finance and colleagues |
| `GET` | `/me` | *any authed* | `200` | Own profile, or `employee: null` |
| `GET` | `/:id` | *any authed* (projected per tier) | `200` | One employee |
| `PATCH` | `/:id` | *any authed* (fields gated by tier) | `200` | Edit; `403` names forbidden fields |
| `GET` | `/:id/insights` | FULL / FINANCE / MANAGER | `200` | Six-month charts |
| `POST` | `/staff` | `SUPER_ADMIN`, `HR_ADMIN` | `201` | **Create a staff account** |
| `PATCH` | `/:id/salary-structure` | `SUPER_ADMIN`, `HR_ADMIN` | `200` | Assign / un-assign a pay band |
| `PATCH` | `/:id/exit` | `SUPER_ADMIN`, `HR_ADMIN` | `200` | Record exit details |
| `GET` | `/:id/documents` | self-or-HR (in handler) | `200` | List documents |
| `POST` | `/:id/documents` | `SUPER_ADMIN`, `HR_ADMIN` (before multer) | `201` | Upload a document |
| `GET` | `/:id/documents/:docId/url` | self-or-HR | `200` | Five-minute signed URL |
| `DELETE` | `/:id/documents/:docId` | HR-only (in handler) | `204` | Delete a document |
| `PATCH` | `/:id/avatar` | self-or-HR (in handler, after multer) | `200` | Set avatar |
| `DELETE` | `/:id/avatar` | self-or-HR (in handler) | `200` | Clear avatar |

Errors are normalised by `middleware/errorHandler.ts` into `{ error: string }`.

---

## Edge Cases

### Creation

| Case | Handling |
| --- | --- |
| Duplicate email, any casing | Lowercased at parse, unique at the DB, `P2002` → `409` |
| `P2002` raised inside the transaction | Caught **around** it — catching inside would continue on an aborted transaction |
| Unknown department / shift | Pre-checked → named `400`, not a foreign-key `500` |
| A non-manager chosen as reporting manager | `400 "That employee is not a reporting manager"` |
| SMTP down | Logged, request still succeeds — the password is also in the response body |
| Cloudinary unconfigured | Irrelevant to creation; no media touched |
| Whitespace-only name | Trimmed then `min(1)` → `400` |
| `2026-02-30` | Round-trip refine → `400 "That date does not exist"` |
| Seeded account | `actorUserId` omitted → event records a null actor, meaning "the system did it" |
| Transaction rolls back | No event is written (asserted by test) |
| Concurrent creations | `IdCounter.upsert` with `increment` is atomic; two concurrent creates take two distinct codes |

### Visibility

| Case | Handling |
| --- | --- |
| A manager views their own record | `SELF`, not `MANAGER` — checked first |
| A *different* manager views the subject | `COLLEAGUE` |
| A manager views someone who reports to nobody | `COLLEAGUE` |
| An employee views a colleague | `COLLEAGUE` — narrowed, never refused |
| Finance opens a profile | Employment + payroll + exit; **no** `personal`, so `nationalId` is structurally absent |
| An administrative account calls `/me` | `{ employee: null }`, not `404` — HR, Finance and Super Admin normally have no personnel record |
| A client reads a group its tier lacks | `tsc` error, because the key is optional on the type |
| `/me` vs `/:id` routing | `/me` is declared first, or Express matches `:id = "me"` |
| Avatar with Cloudinary unconfigured | `avatarUrl: null`, UI falls back to initials |

### Editing

| Case | Handling |
| --- | --- |
| Employee tries to change their own salary structure | Not in `SELF_EDITABLE_FIELDS` → `403` naming it |
| Employee tries to change their bank details | Same — the payroll-diversion vector is closed by omission |
| Finance attempts any write | Empty write set → `403` |
| Several forbidden fields at once | The `403` names **all** of them, not just the first |
| A field submitted with its current value | Skipped by the diff; not written, not audited |
| Every field unchanged | Current view returned, **no** audit row |
| Body `{}` | `400 "No fields to update"` — always a client bug, never a no-op success |
| `null` on a nullable field | Clears it |
| An absent key | Leaves it alone |
| Date comparison | By `getTime()`, so an identical date is not recorded as a change |
| Bank change | `employee.bank_changed` at `WARNING`, carrying names only |
| Phone change | No event — nobody needs `employee.phone_changed` in a dashboard |
| Joining date moved past an existing last working day | `409` |
| Employee set as their own manager | `400` |
| PATCH response vs. GET response | Identical shape — a client replacing its cache from a PATCH must not watch the document list disappear |

### Documents and avatars

| Case | Handling |
| --- | --- |
| Non-HR posts a document | `requireRole` refuses **before** multer buffers the file |
| Non-self, non-HR sets an avatar | Buffered first (the tier needs a DB lookup), then `403` |
| `contract.pdf.exe` | Last dot wins → `exe` → rejected |
| File over the ceiling | `MulterError` translated to `413` naming the limit in MB |
| Two files in one request | `files: 1` → `400 "Send exactly one file"` |
| No file attached | `400 "Attach a file in a `file` field"` |
| Employee deleted between page load and submit | `404` **before** any upload is spent |
| DB write fails after a successful upload | `destroyAsset` compensates — no orphaned billable asset |
| Cloudinary reports the asset already missing on delete | Tolerated; the row is still removed |
| Another employee's document id | Scoped `findFirst` → `404` |
| Signed URL expires | Five minutes; the client re-requests |
| Re-uploading an avatar | Same public id, new version → `publicId#version` busts the CDN |
| Stored value `abc#` | `unpackAvatar` returns the whole string as the public id, not version 0 |
| Clearing when there is no avatar | No-op, still audited |
| Cloudinary unconfigured on upload | `503 "File storage is not configured on this server"` |

### Insights

| Case | Handling |
| --- | --- |
| A month before the employee joined | Blank bar, `display: ""` — never `0` |
| A month before `ATTENDANCE_GO_LIVE` | Same |
| A measured month with no late arrivals | `"0"` — a real and welcome fact |
| A month with no payroll run | `""`, because `৳0` would claim a run happened and paid nothing |
| A leave request spanning two months | Attributed to **both**, clipped per month |
| A single-day `SECOND_HALF` request | Charged as half a day |
| A clip cutting mid-request | The interior edge is a whole day — carrying the request's session onto a clipped boundary would drop half a day |
| A USD expense claim with no FX rate | Counted at face value; dropping it would understate the month silently |
| A subject with no subordinates | `team` omitted entirely |
| A leaver in the team-size series | Counted for months they worked — `lastWorkingDay` is the authority, not `employmentStatus` |
| `SELF` requests their own insights | `403` |
| The client receives that `403` | Renders nothing; the query does not retry a 403 three times |

### Lifecycle

| Case | Handling |
| --- | --- |
| Assigning a retired (inactive) structure | `409` naming it |
| Assigning during a locked payroll month | **Allowed** — a payslip is a frozen snapshot, so a paid month is undisturbed |
| Un-assigning | Explicit `null`; an omitted key is a `400` |
| Recording an exit in a locked month | `409` |
| Editing exit details after settlement approval | `409` — those fields *are* the money |
| Last working day before joining date | `400` |
| Exit reason `DISCHARGE` | `employmentStatus` derived as `TERMINATED` |
| An exited employee | Drops off attendance rosters and the manager picker; the grid clips them at `lastWorkingDay` |

---

## Technical Notes

### Architecture

```text
server/src/modules/employee/
  employee.routes.ts       14 routes; deliberate requireRole placement per route
  employee.controller.ts   Handlers + assertSelfOrHr / assertHrOnly / requireFile
  employee.validators.ts   Zod schemas, including the date round-trip refine
  employee.types.ts        EmployeeView and its optional group interfaces
  employee.access.ts       ★ The single access matrix: tiers, projection, write sets
  employee.service.ts      Creation, reads, salary structure, exit details
  employee.update.ts       The write path — thin on top of employee.access.ts
  employee.media.ts        Documents + avatars + the publicId#version packing
  employee.blockers.ts     Named operational blockers
  employee.insights.ts     Six-month per-person series
  employee.events.ts       joined / bank_changed / exited
  *.test.ts                Colocated, ~1,570 lines across 6 files
```

### Design decisions worth knowing before changing anything

1. **`employee.access.ts` is the only place either matrix lives.** Adding a role check at a call site is how the two copies drift, and the laxer one wins.
2. **Projection, not redaction.** A tier that may not see a group gets a payload with **no such key**. Because every group is optional on `EmployeeView`, the client's type checker enforces the matrix for free.
3. **`editableFields` travels in the payload.** The client renders controls from it and never learns a permission rule.
4. **Reject, never drop, on write.** A silent drop is a `200` for a change that did not happen.
5. **The diff is the audit.** `before`/`after` carry only the keys that actually changed, so the log answers "what changed" rather than "what was sent".
6. **`assertIsReportingManager` is shared** by creation and editing, because a reporting line has to mean the same thing however it was set.
7. **`requireRole` placement relative to multer is a deliberate per-route decision**, driven by whether the rule is resolvable from the JWT alone.
8. **Asset-before-row on delete, row-with-compensation on create.** A dangling row is recoverable; a dangling asset is invisible and billable.
9. **`P2002` is caught around the transaction**, not inside it.
10. **Unmeasured ≠ zero** in every insight series.
11. **Finance authors salary structures, HR assigns them.** The split is the control.

### Constants

| Constant | Value | File |
| --- | --- | --- |
| `INSIGHTS_MONTHS` | 6 | `employee.insights.ts:29` |
| `AVATAR_LIMITS.maxBytes` | 5 MB | `media.upload.ts:18` |
| `DOCUMENT_LIMITS.maxBytes` | 15 MB | `media.upload.ts:23` |
| Multer `files` | 1 | `media.upload.ts:38` |
| Document URL TTL | 5 minutes | `media.service.ts` |
| Employee code format | `BS-<EMP\|MNG>-<5 digits>` | `employee.service.ts:79` |
| `SELF_EDITABLE_FIELDS` | 5 | `employee.access.ts:66` |
| `HR_ONLY_EDITABLE_FIELDS` | 16 | `employee.access.ts:74` |

### Frontend

Four route wrappers (`/hr`, `/admin`, `/finance` list + detail; `/employee/profile`; `/employee/directory`) over three components: `EmployeesPage`, `EmployeeDetailPage` and `MyProfilePage`. `EmployeesPage` derives its role segment from `usePathname()` so the wrappers stay identical one-liners.

There is **no role check anywhere in the profile components.** Cards render if their group is present; edit controls render if `editableFields` intersects the card's field list. `DocumentsCard` takes `canManage` from its caller rather than reading a role — which is how My Profile keeps it read-only while the HR detail page does not.

Query keys: `["employees"]`, `["employee", id]`, `["my-profile"]`, `["employee-insights", id]`, `["departments"]`, `["salary-structures"]`, `["shifts"]`. Mutations invalidate both `["employee", id]` and `["employees"]`, since the directory prints structure names.

Insights are fetched in their own query so a slow aggregation never delays the field cards, and a `403` is not retried.

### Known gaps / limitations (as implemented)

- **No employee deletion.** An employee is exited, never removed. Not identifiable from current implementation whether a hard-delete path is planned.
- **No bulk import.** The domain-agnostic import kernel at `server/src/utils/import/` is used by assets and operating costs but has no employee consumer.
- **`deviceUserId` has no ingestion path.** It is editable by HR and shown at `FULL` tier, but nothing reads it — the biometric hardware phase is not built.
- **No `/manager/employees` route.** Managers reach their reports through Leave and Attendance.
- **Role cannot be changed after creation.** `role` lives on `User` and is not in `HR_ONLY_EDITABLE_FIELDS`, so promoting someone to `REPORTING_MANAGER` is a direct database change.
- **Email cannot be changed after creation.** Same reason — it lives on `User`.
- **The manager picker cannot filter to actual reporting managers**, because `EmployeeView` carries no role. The server rejects a bad choice with a named `400`, so the worst case is a rejected form rather than a bad record.
- **`employeeCode` is immutable through the API** — the seed rewrites it on re-seed, but no endpoint does.
- **No SMTP is configured in this deployment** — credentials emails appear in `heroku logs` only.

---

## Files Reviewed

### Server — the module

- [server/src/modules/employee/employee.routes.ts](../../server/src/modules/employee/employee.routes.ts) — 14 routes
- [server/src/modules/employee/employee.controller.ts](../../server/src/modules/employee/employee.controller.ts)
- [server/src/modules/employee/employee.validators.ts](../../server/src/modules/employee/employee.validators.ts)
- [server/src/modules/employee/employee.types.ts](../../server/src/modules/employee/employee.types.ts)
- [server/src/modules/employee/employee.access.ts](../../server/src/modules/employee/employee.access.ts) — the access matrix
- [server/src/modules/employee/employee.service.ts](../../server/src/modules/employee/employee.service.ts)
- [server/src/modules/employee/employee.update.ts](../../server/src/modules/employee/employee.update.ts)
- [server/src/modules/employee/employee.media.ts](../../server/src/modules/employee/employee.media.ts)
- [server/src/modules/employee/employee.blockers.ts](../../server/src/modules/employee/employee.blockers.ts)
- [server/src/modules/employee/employee.insights.ts](../../server/src/modules/employee/employee.insights.ts)
- [server/src/modules/employee/employee.events.ts](../../server/src/modules/employee/employee.events.ts)

### Server — tests (6 files, ~1,570 lines)

`employee.access.test.ts` · `employee.blockers.test.ts` · `employee.insights.test.ts` · `employee.media.test.ts` · `employee.routes.test.ts` · `employee.service.test.ts` · `employee.update.test.ts`

### Server — cross-cutting

- [server/src/app.ts](../../server/src/app.ts) — mount at `/api/employees`
- [server/src/modules/media/media.upload.ts](../../server/src/modules/media/media.upload.ts) — multer config and error translation
- [server/src/modules/media/media.service.ts](../../server/src/modules/media/media.service.ts) — signed URLs, `destroyAsset`
- [server/src/modules/media/media.provider.ts](../../server/src/modules/media/media.provider.ts) — the only file importing Cloudinary
- [server/src/modules/auth/auth.utils.ts](../../server/src/modules/auth/auth.utils.ts) — `generateTemporaryPassword`, `hashPassword`
- [server/src/modules/auth/mailer.ts](../../server/src/modules/auth/mailer.ts) — `sendStaffCredentialsEmail`
- [server/src/modules/settlement/settlement.validators.ts](../../server/src/modules/settlement/settlement.validators.ts) — `exitDetailsBody`
- [server/src/utils/audit.ts](../../server/src/utils/audit.ts) · [server/src/utils/month-lock.ts](../../server/src/utils/month-lock.ts)
- [server/src/middleware/requireRole.ts](../../server/src/middleware/requireRole.ts), `requireAuth.ts`, `errorHandler.ts`

### Server — consumers

- [server/src/modules/leave/leave.service.ts](../../server/src/modules/leave/leave.service.ts) — imports `visibilityTierFor` and `employeeIdForUser`
- [server/src/modules/settlement/settlement.service.ts](../../server/src/modules/settlement/settlement.service.ts) — `lastWorkingDay`, `exitReason`, `joiningDate`
- [server/src/modules/payroll/payroll.service.ts](../../server/src/modules/payroll/payroll.service.ts) — `salaryStructureId`
- [server/src/modules/attendance/attendance.grid.ts](../../server/src/modules/attendance/attendance.grid.ts) — `joiningDate`, `lastWorkingDay`, `shiftId`, `employmentStatus`

### Database

- [server/prisma/schema.prisma](../../server/prisma/schema.prisma) — `IdCounter` (61–64), `Employee` (67–133), `ExitReason` (135–144), `EmploymentType` (146–151), `EmploymentStatus` (153–158), `Department` (160–166), `DocumentType` (168–175), `Document` (177–…)
- [server/prisma/seed.ts](../../server/prisma/seed.ts) — demo accounts via direct upsert, not `createStaffAccount`
- Migrations: `20260727104524_init` · `20260729131623_attendance_management` · `20260730120000_payroll_management` · `20260801123706_event_log_and_announcements` · `20260803105918_document_cloudinary` · `20260804141016_asset_management`

### Client

- [client/lib/api/employees.ts](../../client/lib/api/employees.ts) — 13 API functions
- [client/lib/api/types.ts](../../client/lib/api/types.ts) — hand-mirrored `EmployeeView` and friends
- [client/components/employees/employees-page.tsx](../../client/components/employees/employees-page.tsx) — directory + Add-employee dialog + result dialog
- [client/components/employees/salary-structure-dialog.tsx](../../client/components/employees/salary-structure-dialog.tsx)
- [client/components/profile/employee-detail-page.tsx](../../client/components/profile/employee-detail-page.tsx)
- [client/components/profile/my-profile-page.tsx](../../client/components/profile/my-profile-page.tsx)
- [client/components/profile/edit-card-dialog.tsx](../../client/components/profile/edit-card-dialog.tsx) — `CARD_FIELDS`
- [client/components/profile/edit-my-details-dialog.tsx](../../client/components/profile/edit-my-details-dialog.tsx)
- [client/components/profile/documents-card.tsx](../../client/components/profile/documents-card.tsx)
- [client/components/profile/avatar-upload.tsx](../../client/components/profile/avatar-upload.tsx)
- [client/components/profile/profile-insights.tsx](../../client/components/profile/profile-insights.tsx)
- [client/components/profile/profile-card.tsx](../../client/components/profile/profile-card.tsx) · `profile-header.tsx` · `account-only-card.tsx` · `leave-balance-card.tsx`
- [client/components/profile/exit-details-dialog.tsx](../../client/components/profile/exit-details-dialog.tsx)
- [client/components/directory/directory-page.tsx](../../client/components/directory/directory-page.tsx) · `colleague-dialog.tsx`
- Route pages: `client/app/(dashboard)/{hr,admin,finance}/employees/page.tsx` and `[id]/page.tsx`; `employee/profile/page.tsx`; `employee/directory/page.tsx`
- Nav entries: `client/components/{admin,hr,finance,employee,manager}/nav-config.ts`

### Existing documentation consulted

- [CLAUDE.md](../../CLAUDE.md) — module inventory, `writeAudit` and import-kernel conventions
- [docs/features/attendance.md](attendance.md) — the downstream consumer of this module's employment fields
- `docs/superpowers/ROADMAP.md` — no deferred employee work listed
- `docs/HR-Payroll-System-Specification.docx` / `.pdf` — **not parsed** (binary); not used as a source

---

## Testing Checklist

### Staff account creation

- [ ] The first `EMPLOYEE` created gets `BS-EMP-00001`
- [ ] The first `REPORTING_MANAGER` gets `BS-MNG-00001`, independent of the EMP counter
- [ ] Sequences zero-pad to five digits
- [ ] Two concurrent creations take two distinct codes
- [ ] The response carries `employeeCode`, `temporaryPassword`, `fullName`, `email`
- [ ] The created user has `mustChangePassword: true`
- [ ] The temporary password is random per creation and never reappears in any later response
- [ ] `Bob@x.com` and `bob@x.com` cannot both be created
- [ ] A whitespace-only full name is rejected
- [ ] A joining date of `2026-02-30` is rejected with "That date does not exist"
- [ ] A malformed joining date names *which* rule broke, not just "Invalid request body"
- [ ] An unknown `departmentId` returns `400`, not a foreign-key `500`
- [ ] An unknown `shiftId` returns `400`
- [ ] A `reportingManagerId` pointing at a non-manager returns `400`
- [ ] A valid reporting manager is accepted and stored
- [ ] The chosen shift is stored; omitting it leaves `shiftId` null
- [ ] A duplicate email returns `409`, not `500`
- [ ] `employee.joined` is emitted, targeted at HR and Super Admin
- [ ] No event is written when the creation transaction rolls back
- [ ] A creation with no `actorUserId` records a null actor
- [ ] An SMTP failure does not fail the request
- [ ] `EMPLOYEE`, `REPORTING_MANAGER` and `FINANCE_OFFICER` all get `403` on `POST /staff`
- [ ] Unauthenticated requests get `401`

### Visibility tiers

- [ ] `visibilityTierFor` returns `SELF` when the viewer is the subject
- [ ] …returns `SELF` (not `MANAGER`) for a reporting manager viewing themselves
- [ ] …returns `FULL` for `SUPER_ADMIN` and `HR_ADMIN`
- [ ] …returns `FINANCE` for a finance officer
- [ ] …returns `MANAGER` for the subject's own reporting manager
- [ ] …returns `COLLEAGUE` for a *different* manager
- [ ] …returns `COLLEAGUE` when the subject reports to nobody
- [ ] `COLLEAGUE` receives `work` and nothing else
- [ ] `MANAGER` receives `work` + `employment`, but no `payroll` and no `personal`
- [ ] `FINANCE` receives `employment` + `payroll` + `exit`, but no `personal` and no `contact`
- [ ] `nationalId` never appears for `FINANCE`, `MANAGER` or `COLLEAGUE`
- [ ] `SELF` receives every group except `deviceUserId`
- [ ] `FULL` receives the same groups as `SELF`, plus `deviceUserId`
- [ ] `exit` is `null` for a current employee and populated for a leaver
- [ ] Documents and blockers appear only when passed (SELF/FULL)
- [ ] `editableFields` is present on every projection
- [ ] `GET /api/employees` returns work-identity-only rows to an `EMPLOYEE` caller
- [ ] …returns payroll columns to `FINANCE`
- [ ] `GET /api/employees` no longer `403`s an `EMPLOYEE`
- [ ] `/me` routes to the profile handler, not to `:id`
- [ ] `/me` returns `employee: null` for an administrative account, not `404`
- [ ] `GET /:id` `404`s an unknown id
- [ ] `getEmployee` never refuses a colleague — it narrows

### Editing

- [ ] `SELF` can change their own phone
- [ ] A disallowed field returns `403`, and the value is **not** changed
- [ ] The `403` names *every* forbidden field, not just the first
- [ ] `FINANCE` is refused any write at all
- [ ] `FULL` can change a bank field
- [ ] `null` clears a field
- [ ] An absent key leaves the field alone
- [ ] An empty body returns `400 "No fields to update"`
- [ ] A `YYYY-MM-DD` date is stored at UTC midnight
- [ ] A future date of birth is rejected
- [ ] An unknown department is rejected
- [ ] An employee cannot be set as their own reporting manager
- [ ] A joining date after an existing last working day returns `409`
- [ ] An unknown employee returns `404`
- [ ] The audit records **only** the fields that actually changed
- [ ] No audit row is written when nothing changed
- [ ] `employee.bank_changed` fires on a bank edit
- [ ] The bank event carries field **names**, never values
- [ ] A phone change emits **no** event
- [ ] The PATCH response includes documents and blockers on a SELF edit
- [ ] …and on a FULL edit
- [ ] …and omits them for every other tier, matching `getEmployee`

### Documents

- [ ] Unauthenticated document list returns `401`
- [ ] HR can list any employee's documents
- [ ] An employee can list their own
- [ ] An employee listing somebody else's gets `403`
- [ ] `FINANCE` listing documents gets `403`
- [ ] HR can upload as multipart
- [ ] An employee uploading gets `403` — and the file is never buffered
- [ ] No file attached returns `400`
- [ ] An unknown document type returns `400`
- [ ] A disallowed format is rejected before reaching the service
- [ ] `contract.pdf.exe` is rejected
- [ ] A file over 15 MB returns `413` naming the ceiling
- [ ] Two files in one request return `400`
- [ ] The upload uses a public id scoped to the employee
- [ ] `bytes` and `format` come from Cloudinary, not the client's claim
- [ ] The uploader's file name is preserved
- [ ] The upload is audited
- [ ] A stale employee id `404`s **without** spending an upload
- [ ] A failed row write destroys the uploaded asset
- [ ] A signed URL is returned with an expiry ~5 minutes out
- [ ] Another employee's document id `404`s
- [ ] Deletion destroys the Cloudinary asset **before** deleting the row
- [ ] Deletion still removes the row when Cloudinary reports the asset missing
- [ ] HR can delete; an employee cannot

### Avatars

- [ ] An employee can upload their own avatar
- [ ] An employee setting somebody else's gets `403`
- [ ] HR can set anyone's
- [ ] A PDF is rejected as an avatar
- [ ] A file over 5 MB returns `413`
- [ ] Re-upload uses the stable public id so the asset is replaced
- [ ] `publicId#version` is stored so a CDN cache can be busted
- [ ] `unpackAvatar` splits a packed value correctly
- [ ] …treats an unversioned value as the whole public id
- [ ] …does not read a trailing `#` as version 0
- [ ] …rejects a non-numeric version
- [ ] `DELETE` clears the column and destroys the asset
- [ ] Clearing with no avatar present is a no-op
- [ ] A stale employee id `404`s without spending an upload
- [ ] With Cloudinary unconfigured, reads still succeed with `avatarUrl: null`
- [ ] With Cloudinary unconfigured, uploads return `503`

### Insights

- [ ] An unknown employee returns `404`
- [ ] `COLLEAGUE` gets `403`
- [ ] `SELF` gets `403`
- [ ] A manager who is not *this* employee's manager gets `403`
- [ ] `FINANCE` gets money series and nothing else
- [ ] `MANAGER` gets people series and no money
- [ ] `FULL` gets everything
- [ ] `team` is omitted when the subject has no subordinates
- [ ] `team` appears when they do
- [ ] Months before the employee joined have an **empty** display
- [ ] A measured month with no late arrivals shows `"0"`
- [ ] All series share one month axis
- [ ] Leave decisions are queried on the subject's **User** id, not employee id
- [ ] A leave request spanning two months is attributed to both
- [ ] A single-day `SECOND_HALF` request charges half a day
- [ ] A month with no payroll run shows an empty display, not `৳0`
- [ ] The client does not retry a `403` from this endpoint

### Salary structure

- [ ] HR can assign; the change is audited **by structure name**
- [ ] An explicit `null` un-assigns without looking up a structure
- [ ] An omitted `salaryStructureId` key returns `400`
- [ ] An unknown employee returns `404`
- [ ] An unknown structure returns `404`
- [ ] An inactive structure returns `409` naming it
- [ ] Assignment succeeds even when the payroll month is locked
- [ ] `EMPLOYEE` gets `403`; `FINANCE` gets `403`
- [ ] Assigning clears the "Payroll runs cannot process this employee" blocker

### Exit details

- [ ] A last working day before the joining date returns `400`
- [ ] A locked payroll month returns `409`
- [ ] An `APPROVED` or `PAID` settlement freezes the fields (`409`)
- [ ] `TERMINATION`, `DISMISSAL`, `DISCHARGE`, `RETRENCHMENT` derive `TERMINATED`
- [ ] `RESIGNATION`, `RETIREMENT`, `CONTRACT_END`, `DEATH` derive `RESIGNED`
- [ ] The change is audited with before/after
- [ ] `employee.exited` is emitted carrying the reason and last day, never a figure
- [ ] `exitNote` accepts up to 1000 chars and is optional
- [ ] After the exit, the attendance grid clips the person at their last working day
- [ ] After the exit, they disappear from the manager picker and attendance rosters

### Blockers

- [ ] A complete record produces no blockers
- [ ] A missing salary structure names what it blocks, not what is empty
- [ ] Missing routing number and missing account number are reported **separately**
- [ ] A missing `CONTRACT` document is reported
- [ ] Missing `nationalId` **and** no NID scan is reported
- [ ] An NID scan satisfies the requirement without the typed field
- [ ] A missing emergency contact is reported
- [ ] A missing blood group produces **no** blocker

### UI

- [ ] The Add-employee dialog blocks submit until the five required fields are filled
- [ ] The manager picker lists only `ACTIVE` employees
- [ ] The result dialog shows the temporary password once, with a working Copy button
- [ ] The "No salary structure" stat counts only rows that carry a `payroll` group
- [ ] A `COLLEAGUE`-tier row renders "—" for joined/status rather than crashing
- [ ] The Assign/Change action is absent for Finance, without the component knowing about Finance
- [ ] A card's Edit control appears only when the tier can write at least one of its fields
- [ ] My Profile renders the documents card **read-only**
- [ ] My Profile shows the account-only card for an administrative account
- [ ] The directory shows work identity only and opens a contact dialog
- [ ] Blockers render as amber banners above the cards on the HR detail page
- [ ] Insights render nothing (not an error) for a tier that gets `403`
- [ ] Editing a card invalidates both `["employee", id]` and `["employees"]`
- [ ] Avatars fall back to initials when `avatarUrl` is null
