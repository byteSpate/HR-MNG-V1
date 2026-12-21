# A Sales Manager is a lead, not an admin

On 2026-12-22 we added the Sales Manager role between Sales User and Sales Admin.

The server asks two questions in `sales.access.ts`. `isSalesAdmin` means Super Admin or
Sales Admin. `isSalesLead` means those two or a Sales Manager. Every role check uses one of
them on purpose.

A Sales Manager gets the team work: every account, opportunity, contact, project, meeting and
task; owners and collaborators; the Funnel meeting; past Won dates; the Heatmap list.

These stay with the Sales Admin, because they are about money, private notes or who may do
what: permission switches; correcting a wrong Won, Lost or Cancelled; the customer payments
list; Management Notes; setting targets for oneself; costing and BOQ links.

`target.set` is the one switch that still applies to a Sales Manager. Adding a role later means
answering both questions again.
