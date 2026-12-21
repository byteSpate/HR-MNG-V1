# Won sales carry a type

On 2026-12-21 we changed when a Project starts. This supersedes the manual start rule in [ADR 0005](0005-project-is-its-own-record.md).

Every new Won Opportunity records what we sold. For Networking, the person marking it Won chooses Products only or A solution. Every Application sale is a Project. For solutions and Applications, the same transaction records the win and creates the Project with the Opportunity owner as manager. A failed start rolls back the win.

Won Projects lists Opportunities so that product deliveries appear without adding empty Projects to reports. Older wins with a Project are classified as Projects. The rest stay Not sorted until someone chooses.

Starting a Project later still requires permission and copies delivered lines to Done. Changing back to Product requires an untouched Networking Project. Correcting a win also checks for money and deliveries. Credit and money stay on the Opportunity.
