// Adds one demo manager and one demo employee through the API, as HR would.
// The address is fixed, so this can only reach the local verify server.
const API = "http://localhost:4100"
const PASSWORD = "Demo@12345" // the public demo password from prisma/seed.ts

async function call(method, path, body, token) {
  const res = await fetch(API + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(data)}`)
  return data
}

const { accessToken: hr } = await call("POST", "/api/auth/login", { email: "hr@demo.com", password: PASSWORD })
const departments = await call("GET", "/api/departments", undefined, hr)
const department = departments.find((d) => d.name === "Software Development")
const today = new Date().toISOString().slice(0, 10)

for (const [fullName, email, role, designation] of [
  ["Demo Manager", "manager@demo.com", "REPORTING_MANAGER", "Team Lead"],
  ["Demo Employee", "employee@demo.com", "EMPLOYEE", "Engineer"],
]) {
  const made = await call("POST", "/api/employees/staff", {
    fullName, email, role, designation,
    departmentId: department.id, employmentType: "FULL_TIME", joiningDate: today,
  }, hr)
  const { accessToken } = await call("POST", "/api/auth/staff-login", {
    employeeId: made.employeeCode, password: made.temporaryPassword,
  })
  await call("POST", "/api/auth/change-password", {
    currentPassword: made.temporaryPassword, newPassword: PASSWORD,
  }, accessToken)
  console.log(`${role}: ${made.employeeCode}`)
}
