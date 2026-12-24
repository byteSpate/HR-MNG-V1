"use client"

import {
  RiBookOpenLine,
  RiBox3Line,
  RiDashboardLine,
  RiFileTextLine,
  RiInformationLine,
  RiPulseLine,
  RiTaskLine,
} from "@remixicon/react"
import { DocumentsPanel } from "@/components/sales/opportunities/documents-panel"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import { ApplicationActions, ApplicationTabs } from "./app-project-tabs"
import Link from "next/link"
import { BackLink } from "@/components/sales/shared/back-link"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { getProject } from "@/lib/api/sales/projects"
import { projectWriteKeys, salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { ProjectSummary } from "@/lib/api/types"
import { TONE, toMessage } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { RecordTabs } from "@/components/sales/shared/record-tabs"
import { ProjectOverviewTab } from "@/components/sales/projects/project-overview-tab"
import { ProjectDetailsTab } from "@/components/sales/projects/project-details-tab"
import { ProjectProductsTab } from "@/components/sales/projects/project-products-tab"
import { ProjectTasksTab } from "@/components/sales/projects/project-tasks-tab"
import { ProjectDailyLogTab } from "@/components/sales/projects/project-daily-log-tab"
import { ProjectStatusTab } from "@/components/sales/projects/project-status-tab"
import { PROJECT_STATUS_LABEL, PROJECT_STATUS_TONE } from "@/components/sales/projects/project-shared"
import { Skeleton } from "@/components/ui/skeleton"
import { Heading } from "@/components/ds/heading"

type ProjectTab = "overview" | "details" | "products" | "documents" | "status" | "tasks" | "daily-log"

/**
 * The Project page (spec 2026-09-28 §1.7, §1.9, and 2026-09-30): a header
 * card, then Overview, Details, Products and Status. Every write on this page
 * returns the whole `ProjectSummary`, so the open Project is set from the
 * response rather than refetched; the lists and the Opportunity's page still
 * need invalidating.
 */
export function ProjectDetail({ projectId, initialTab }: { projectId: string; initialTab: string | null }) {
  const { accessToken, status: sessionStatus } = useSession()
  const queryClient = useQueryClient()
  const { can } = useSalesPermissions()

  const query = useQuery({
    queryKey: salesKeys.project(projectId),
    queryFn: () => getProject(accessToken!, projectId),
    enabled: sessionStatus === "authenticated" && !!accessToken,
  })

  const project = query.data
  const application = project?.opportunity.track === "SOFTWARE_DEVELOPMENT"

  /** Every write ends here: take the server's answer as the page's truth. */
  const onSaved = (updated: ProjectSummary) => {
    queryClient.setQueryData(salesKeys.project(updated.id), updated)
    for (const key of projectWriteKeys(updated.id, updated.opportunity.id)) {
      queryClient.invalidateQueries({ queryKey: key })
    }
  }

  return (
    <>
      <div className="pt-7 pb-4">
        <BackLink href="/sales/projects" label="Won Projects" />
      </div>

      {sessionStatus === "loading" || query.isPending ? (
        <div className="rounded-md border border-line bg-surface px-5.5 py-5">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="mt-2.5 h-3.5 w-64" />
        </div>
      ) : query.isError ? (
        <div className="rounded-md border border-line bg-surface px-5.5 py-8 text-center">
          <span className="mx-auto mb-2.5 flex size-9 items-center justify-center rounded-md bg-danger-tint text-danger">
            <span aria-hidden>!</span>
          </span>
          {/* Verbatim: "That Project does not exist, or is not yours" already
              says the right thing. */}
          <p className="text-body-sm font-semibold text-danger">{toMessage(query.error)}</p>
        </div>
      ) : project ? (
        <>
          <div className="rounded-md border border-line bg-surface px-5.5 py-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className={`font-mono text-caption ${TONE.muted}`}>{project.serial}</span>
              <Heading level="page">{project.name}</Heading>
              <Tag label={PROJECT_STATUS_LABEL[project.status]} tone={PROJECT_STATUS_TONE[project.status]} />
              {application && <ApplicationActions project={project} onSaved={onSaved} />}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-body-sm text-ink-muted">
              <Link href={`/sales/accounts/${project.salesAccount.id}`} className="font-semibold hover:underline pointer-coarse:inline-block pointer-coarse:py-3">
                {project.salesAccount.name}
              </Link>
              <Link href={`/sales/opportunities/${project.opportunity.id}`} className="font-semibold hover:underline pointer-coarse:inline-block pointer-coarse:py-3">
                {project.opportunity.serial}
              </Link>
              <span>Project Manager: {project.manager.fullName}</span>
            </div>
            {/* Louder than a muted note: a manager who can no longer work the
                account cannot approve the Project's own work either. */}
            {!project.manager.onAccount ? (
              <p className="mt-3 flex items-start gap-1.5 rounded-md border border-warning-line bg-warning-tint px-3 py-2 text-caption leading-relaxed text-warning">
                <span aria-hidden>{project.manager.fullName}</span> is no longer on this account. Choose a new Project
                Manager.
              </p>
            ) : null}
          </div>

          {application ? <ApplicationTabs project={project} onSaved={onSaved} initialTab={initialTab} /> : <RecordTabs<ProjectTab>
            initialTab={initialTab}
            tabs={[
              { value: "overview", icon: RiDashboardLine, label: "Overview", content: <ProjectOverviewTab project={project} onSaved={project.canManage && can("project.edit") ? onSaved : undefined} /> },
              { value: "details", icon: RiInformationLine, label: "Details", content: <ProjectDetailsTab project={project} onSaved={onSaved} /> },
              { value: "products", icon: RiBox3Line, label: "Products", content: <ProjectProductsTab project={project} onSaved={onSaved} /> },
              { value: "documents", icon: RiFileTextLine, label: "Documents", content: <DocumentsPanel opportunityId={project.opportunity.id} canManage canRemoveLinks={can("opportunity.remove_document")} /> },
              { value: "status", icon: RiPulseLine, label: "Status", content: <ProjectStatusTab project={project} onSaved={onSaved} /> },
              { value: "tasks", icon: RiTaskLine, label: "Tasks", content: <ProjectTasksTab project={project} /> },
              { value: "daily-log", icon: RiBookOpenLine, label: "Daily Log", content: <ProjectDailyLogTab project={project} /> },
            ]}
          />}
        </>
      ) : null}
    </>
  )
}
