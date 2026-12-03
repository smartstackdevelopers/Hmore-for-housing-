/**
 * Central navigation config for the F1.9 dashboard shell.
 * Visibility is filtered by API permissions — never treat UI hiding as authorization.
 */

import { canAny, type ApprovedRole, type PermissionId } from "@/lib/rbac";

export type NavItem = {
  id: string;
  label: string;
  href: string;
  /** Any of these permissions grants visibility. Empty = visible when authenticated. */
  anyOf?: PermissionId[];
  /** Limit to these roles even if a permission matches (optional). */
  roles?: ApprovedRole[];
  section?: "primary" | "records" | "platform" | "account";
};

export const DASHBOARD_NAV: NavItem[] = [
  {
    id: "home",
    label: "Dashboard",
    href: "/dashboard",
    section: "primary",
  },
  {
    id: "tenants",
    label: "Tenants",
    href: "/tenants",
    anyOf: ["tenants.read", "tenants.manage"],
    section: "records",
  },
  {
    id: "properties",
    label: "Properties",
    href: "/properties",
    anyOf: ["properties.read", "properties.manage"],
    section: "records",
  },
  {
    id: "landlord-enterprise",
    label: "Landlord portfolio",
    href: "/dashboard/landlord",
    anyOf: [
      "properties.manage",
      "rent_records.manage",
      "inspections.manage",
      "repairs.status.read",
      "maintenance.read.property",
    ],
    roles: ["landlord", "organisation_admin", "super_admin"],
    section: "records",
  },
  {
    id: "rooms",
    label: "Rooms",
    href: "/rooms",
    anyOf: ["rooms.read", "rooms.manage"],
    section: "records",
  },
  {
    id: "files",
    label: "Private files",
    href: "/dashboard/files",
    anyOf: ["files.read", "files.manage"],
    section: "records",
  },
  {
    id: "documents",
    label: "Documents",
    href: "/dashboard/documents",
    anyOf: ["documents.read.meta"],
    section: "records",
  },
  {
    id: "communications",
    label: "Communications",
    href: "/dashboard/communications",
    anyOf: [
      "communication.messages.read",
      "communication.deliveries.read",
      "communication.reminders.manage",
      "communication.announcements.read",
    ],
    section: "records",
  },
  {
    id: "community-directory",
    label: "Community directory",
    href: "/dashboard/community-directory",
    anyOf: ["organisations.manage", "organisation.settings.manage"],
    roles: ["organisation_admin", "super_admin"],
    section: "records",
  },
  {
    id: "help-near-me",
    label: "Help Near Me reports",
    href: "/dashboard/help-near-me",
    anyOf: ["organisations.manage", "organisation.settings.manage"],
    roles: ["organisation_admin", "super_admin"],
    section: "records",
  },
  {
    id: "employment-support",
    label: "Employment support",
    href: "/dashboard/employment-support",
    anyOf: [
      "employment.prep.read.assigned",
      "employment_support.manage.assigned",
      "tenants.manage",
    ],
    roles: ["support_worker", "organisation_admin", "super_admin"],
    section: "records",
  },
  {
    id: "wellbeing-resources",
    label: "Wellbeing resources",
    href: "/dashboard/wellbeing-resources",
    anyOf: ["wellbeing.resources.manage", "tenants.manage"],
    roles: ["organisation_admin", "super_admin"],
    section: "records",
  },
  {
    id: "ali-journey",
    label: "Sample tenant journey",
    href: "/dashboard/journeys/ali",
    section: "platform",
  },
  {
    id: "reports",
    label: "Reports",
    href: "/dashboard/reports",
    anyOf: [
      "reports.dashboard.view",
      "reports.housing.view",
      "reports.complaints.view",
      "reports.caseload.view",
      "reports.occupancy.view",
      "reports.plans.view",
      "reports.schedule.manage",
      "reports.alerts.view",
      "reports.export.csv",
      "reports.export.pdf",
      "reports.export.excel",
      "reports.read",
    ],
    section: "records",
  },
  {
    id: "automation",
    label: "Automation",
    href: "/dashboard/automation",
    anyOf: ["automation.rules.read", "automation.rules.manage", "automation.runs.read"],
    section: "records",
  },
  {
    id: "governance",
    label: "Governance",
    href: "/dashboard/governance",
    anyOf: [
      "platform_governance.read",
      "platform_governance.manage",
      "platform_governance.compliance",
      "privacy.read",
      "privacy.manage",
    ],
    section: "records",
  },
  {
    id: "platform-admin",
    label: "Platform admin",
    href: "/dashboard/platform-admin",
    anyOf: ["platform.settings.manage", "platform_governance.manage", "platform.monitoring.read"],
    section: "records",
  },
  {
    id: "advanced-automation",
    label: "Advanced workflows",
    href: "/dashboard/advanced-automation",
    anyOf: [
      "advanced_automation.read",
      "advanced_automation.manage",
      "advanced_automation.reports",
      "automation.rules.read",
      "automation.rules.manage",
    ],
    section: "records",
  },
  {
    id: "integrations",
    label: "Integrations",
    href: "/dashboard/integrations",
    anyOf: ["integrations.read", "integrations.manage"],
    section: "records",
  },
  {
    id: "integration-hub",
    label: "Integration hub",
    href: "/dashboard/integration-hub",
    anyOf: [
      "integration_hub.read",
      "integration_hub.manage",
      "integration_hub.reports",
      "integrations.read",
      "integrations.manage",
    ],
    section: "records",
  },
  {
    id: "voice-calling",
    label: "AI voice calling",
    href: "/dashboard/voice-calling",
    anyOf: ["voice_calling.read", "voice_calling.manage"],
    section: "records",
  },
  {
    id: "safeguarding-alerts",
    label: "Safeguarding alerts",
    href: "/dashboard/safeguarding-alerts",
    anyOf: ["safeguarding_alerts.read", "safeguarding_alerts.manage"],
    section: "records",
  },
  {
    id: "rent-payments",
    label: "Rent payments",
    href: "/dashboard/rent-payments",
    anyOf: ["rent_payments.read", "rent_payments.manage", "rent_payments.read.own"],
    section: "records",
  },
  {
    id: "lms",
    label: "Learning",
    href: "/dashboard/lms",
    anyOf: ["lms.read", "lms.learn", "lms.manage", "lms.tenant.learn"],
    section: "records",
  },
  {
    id: "contractor-marketplace",
    label: "Contractor marketplace",
    href: "/dashboard/contractor-marketplace",
    anyOf: [
      "contractor_marketplace.read",
      "contractor_marketplace.manage",
      "contractor_marketplace.workspace",
    ],
    section: "records",
  },
  {
    id: "digital-id-esign",
    label: "Digital ID & e-sign",
    href: "/dashboard/digital-id-esign",
    anyOf: ["digital_id_esign.read", "digital_id_esign.sign", "digital_id_esign.manage", "digital_id_esign.sign.request"],
    section: "records",
  },
  {
    id: "benefits-navigator",
    label: "Benefits navigator",
    href: "/dashboard/benefits-navigator",
    anyOf: ["benefits_navigator.read", "benefits_navigator.tenant", "benefits_navigator.manage", "benefits_navigator.staff.assist"],
    section: "records",
  },
  {
    id: "tenant-engagement",
    label: "Tenant engagement",
    href: "/dashboard/tenant-engagement",
    anyOf: ["tenant_engagement.read", "tenant_engagement.tenant", "tenant_engagement.manage", "tenant_engagement.staff"],
    section: "records",
  },
  {
    id: "room-occupancy",
    label: "Room occupancy",
    href: "/dashboard/room-occupancy",
    anyOf: [
      "occupancy.read",
      "occupancy.alerts.manage",
      "occupancy.settings.manage",
      "occupancy.counts.correct",
    ],
    section: "records",
  },
  {
    id: "privacy",
    label: "Privacy",
    href: "/dashboard/privacy",
    anyOf: ["privacy.read", "privacy.manage"],
    section: "records",
  },
  {
    id: "backups",
    label: "Backups",
    href: "/dashboard/backups",
    anyOf: ["backup.read", "backup.manage"],
    section: "records",
  },
  {
    id: "performance",
    label: "Performance",
    href: "/dashboard/performance",
    anyOf: ["performance.read", "performance.benchmark.run", "platform.monitoring.read"],
    section: "records",
  },
  {
    id: "finance",
    label: "Finance",
    href: "/dashboard/finance",
    anyOf: [
      "finance.records.read",
      "finance.records.manage",
      "finance.budgets.read",
      "finance.budgets.manage",
      "finance.reports.view",
      "finance.exports",
    ],
    section: "records",
  },
  {
    id: "council-portal",
    label: "Council portal",
    href: "/dashboard/council-portal",
    // Visible to non-tenant staff (admins + invited officers with a core membership).
    // API still enforces council_portal.manage vs officer grant.
    roles: [
      "super_admin",
      "organisation_admin",
      "landlord",
      "support_worker",
      "maintenance_contractor",
    ],
    section: "records",
  },
  {
    id: "ai-costs",
    label: "AI costs",
    href: "/dashboard/ai-costs",
    anyOf: ["ai.cost.dashboard.view", "ai.platform.cost.view", "ai.usage.read"],
    section: "platform",
  },
  {
    id: "case-summaries",
    label: "Case summaries",
    href: "/dashboard/case-summaries",
    anyOf: ["ai.case_summary.run", "ai.case_summary.read", "ai.case_summary.review"],
    section: "records",
  },
  {
    id: "notes-analysis",
    label: "Notes analysis",
    href: "/dashboard/notes-analysis",
    anyOf: [
      "ai.notes.analysis.inbox.read",
      "ai.notes.analysis.read",
      "ai.notes.analysis.review",
      "ai.notes.analysis.run",
    ],
    section: "records",
  },
  {
    id: "org-workflows",
    label: "Approvals & workflows",
    href: "/dashboard/org-workflows",
    anyOf: [
      "approvals.inbox.read",
      "organisation.workflows.manage",
      "organisation.forms.manage",
      "organisation.forms.submit",
      "secure_sharing.read",
    ],
    section: "records",
  },
  {
    id: "organisations",
    label: "Organisations",
    href: "/dashboard/super-admin/organisations",
    anyOf: ["organisations.create", "organisations.manage", "organisations.read"],
    roles: ["super_admin"],
    section: "platform",
  },
  {
    id: "registration-approvals",
    label: "Registration approvals",
    href: "/dashboard/approvals/registrations",
    anyOf: ["platform_governance.manage", "organisation.memberships.manage", "organisations.manage"],
    roles: ["organisation_admin", "super_admin"],
    section: "platform",
  },
  {
    id: "inspections",
    label: "Inspections",
    href: "/dashboard/landlord#inspections",
    anyOf: ["inspections.manage", "properties.manage"],
    roles: ["landlord", "organisation_admin"],
    section: "records",
  },

  {
    id: "caseload",
    label: "Caseload",
    href: "/dashboard/support-worker",
    anyOf: ["support_notes.read.assigned"],
    roles: ["support_worker"],
    section: "records",
  },
  {
    id: "tenant-timeline",
    label: "Tenant timeline",
    href: "/dashboard/support-worker",
    anyOf: ["timeline.read"],
    roles: ["support_worker", "organisation_admin"],
    section: "records",
  },
  {
    id: "support-plans-dashboard",
    label: "Support plans",
    href: "/dashboard/support-plans",
    anyOf: ["support_plans.read", "support_plans.manage"],
    roles: ["support_worker", "organisation_admin", "super_admin"],
    section: "records",
  },
  {
    id: "support-audit",
    label: "Support audit",
    href: "/dashboard/support-audit",
    anyOf: ["support_plans.manage"],
    roles: ["support_worker", "organisation_admin", "super_admin"],
    section: "records",
  },
  {
    id: "case-assignments",
    label: "Case assignments",
    href: "/dashboard/case-assignments",
    anyOf: ["tenants.manage"],
    roles: ["organisation_admin"],
    section: "records",
  },
  {
    id: "handovers",
    label: "Handovers",
    href: "/dashboard/handovers",
    anyOf: ["support_notes.read.assigned", "tenants.manage"],
    section: "records",
  },
  {
    id: "rota",
    label: "Rota",
    href: "/dashboard/rota",
    anyOf: ["organisation.users.manage", "organisation.users.read", "visits.manage.assigned"],
    section: "records",
  },
  {
    id: "visits",
    label: "Visits",
    href: "/dashboard/visits",
    anyOf: ["visits.manage.assigned", "tenants.manage"],
    section: "records",
  },
  {
    id: "tasks",
    label: "Tasks",
    href: "/dashboard/tasks",
    anyOf: ["tasks.manage.assigned", "tenants.manage"],
    section: "records",
  },
  {
    id: "training",
    label: "Training",
    href: "/dashboard/training",
    anyOf: ["training.records.manage", "training.records.read.own"],
    section: "records",
  },
  {
    id: "safeguarding",
    label: "Safeguarding",
    href: "/dashboard/safeguarding",
    anyOf: ["safeguarding.reminders.manage", "safeguarding.reminders.manage.assigned"],
    section: "records",
  },
  {
    id: "compliance-agent",
    label: "Compliance agent",
    href: "/dashboard/compliance-agent",
    anyOf: ["ai.compliance.run", "ai.compliance.read", "compliance.check"],
    section: "records",
  },
  {
    id: "operational-search",
    label: "Operational search",
    href: "/dashboard/operational-search",
    anyOf: ["operational_search.run"],
    section: "records",
  },
  {
    id: "report-drafts",
    label: "Report drafts",
    href: "/dashboard/report-drafts",
    anyOf: ["report_drafts.generate", "report_drafts.read", "report_drafts.review"],
    section: "records",
  },
  {
    id: "ai-activity",
    label: "AI activity",
    href: "/dashboard/ai-activity",
    anyOf: [
      "ai.activity.read",
      "ai.activity.feedback.submit",
      "ai.activity.feedback.review",
    ],
    section: "records",
  },
  {
    id: "ai-feature-flags",
    label: "AI feature flags",
    href: "/dashboard/ai-feature-flags",
    anyOf: ["ai.feature_flags.read", "ai.feature_flags.manage"],
    section: "records",
  },



  {
    id: "duplicate-detection",
    label: "Duplicate detection",
    href: "/dashboard/duplicate-detection",
    anyOf: [
      "duplicate_detection.run",
      "duplicate_detection.read",
      "duplicate_detection.review",
    ],
    section: "records",
  },
  {
    id: "tenant-assistant",
    label: "Tenant assistant",
    href: "/dashboard/tenant-assistant",
    anyOf: ["ai.tenant_assistant.ask"],
    section: "records",
  },
  {
    id: "incidents",
    label: "Incidents",
    href: "/dashboard/incidents",
    anyOf: ["incidents.manage", "incidents.read.assigned", "incidents.create.assigned"],
    section: "records",
  },
  {
    id: "workload",
    label: "Workload",
    href: "/dashboard/workload",
    anyOf: ["workload.read", "workload.read.own"],
    section: "records",
  },
  {
    id: "housing-applications",
    label: "Housing applications",
    href: "/dashboard/housing-applications",
    anyOf: [
      "applications.manage",
      "applications.review",
      "applications.read.own",
      "applications.read.assigned",
      "applications.create.own",
      "applications.create.assigned",
    ],
    section: "records",
  },
  {
    id: "complaints",
    label: "Complaints",
    href: "/dashboard/complaints",
    anyOf: [
      "complaints.manage",
      "complaints.read.own",
      "complaints.read.assigned",
      "complaints.create.own",
      "complaints.create.assigned",
      "complaints.read.property",
    ],
    section: "records",
  },
  {
    id: "maintenance",
    label: "Maintenance",
    href: "/dashboard/maintenance",
    anyOf: [
      "maintenance.manage",
      "maintenance.read.own",
      "maintenance.read.assigned",
      "maintenance.create.own",
      "maintenance.create.assigned",
      "maintenance.read.property",
    ],
    section: "records",
  },
  {
    id: "waiting-list",
    label: "Waiting list",
    href: "/dashboard/waiting-list",
    anyOf: ["waiting_list.manage", "waiting_list.read"],
    section: "records",
  },
  {
    id: "occupancy-survey",
    label: "Occupancy survey",
    href: "/dashboard/occupancy-survey",
    anyOf: ["occupancy.read", "occupancy.alerts.manage", "inspections.manage"],
    section: "records",
  },
  {
    id: "audit",
    label: "Audit logs",
    href: "/dashboard/audit",
    anyOf: ["audit_logs.read"],
    section: "platform",
  },
  {
    id: "account",
    label: "Account",
    href: "/account",
    section: "account",
  },
  {
    id: "health",
    label: "Service status",
    href: "/health",
    section: "account",
  },
];

export function filterNavItems(
  items: NavItem[],
  options: {
    permissions?: PermissionId[];
    role?: string | null;
    authenticated: boolean;
  },
): NavItem[] {
  if (!options.authenticated) {
    return [];
  }
  return items.filter((item) => {
    if (item.roles && item.roles.length > 0) {
      if (!options.role || !item.roles.includes(options.role as ApprovedRole)) {
        return false;
      }
    }
    if (!item.anyOf || item.anyOf.length === 0) {
      return true;
    }
    return canAny(options.permissions, item.anyOf);
  });
}

export type NavArea = {
  id: string;
  label: string;
  items: NavItem[];
};

const NAV_AREAS: { id: string; label: string; itemIds: string[] }[] = [
  { id: "overview", label: "Overview", itemIds: ["home", "landlord-enterprise", "caseload"] },
  {
    id: "housing",
    label: "Housing",
    itemIds: [
      "properties",
      "rooms",
      "tenants",
      "housing-applications",
      "waiting-list",
      "rent-payments",
      "room-occupancy",
      "occupancy-survey",
    ],
  },
  {
    id: "people",
    label: "People & support",
    itemIds: [
      "tenant-timeline",
      "support-plans-dashboard",
      "support-audit",
      "case-assignments",
      "visits",
      "tasks",
      "handovers",
      "rota",
      "workload",
      "training",
      "lms",
    ],
  },
  {
    id: "safety",
    label: "Safety",
    itemIds: ["safeguarding", "safeguarding-alerts", "incidents"],
  },
  {
    id: "operations",
    label: "Operations",
    itemIds: [
      "maintenance",
      "complaints",
      "contractor-marketplace",
      "org-workflows",
      "automation",
      "advanced-automation",
      "finance",
    ],
  },
  {
    id: "comms",
    label: "Communication & files",
    itemIds: ["communications", "documents", "files", "digital-id-esign"],
  },
  {
    id: "community",
    label: "Community",
    itemIds: [
      "community-directory",
      "help-near-me",
      "employment-support",
      "wellbeing-resources",
      "benefits-navigator",
      "tenant-engagement",
    ],
  },
  {
    id: "insights",
    label: "Insights",
    itemIds: ["reports", "report-drafts", "operational-search", "council-portal"],
  },
  {
    id: "ai",
    label: "AI tools",
    itemIds: [
      "case-summaries",
      "notes-analysis",
      "compliance-agent",
      "duplicate-detection",
      "tenant-assistant",
      "voice-calling",
      "ai-activity",
      "ai-feature-flags",
      "ai-costs",
    ],
  },
  {
    id: "platform",
    label: "Platform",
    itemIds: [
      "organisations",
      "platform-admin",
      "governance",
      "audit",
      "privacy",
      "backups",
      "performance",
      "integrations",
      "integration-hub",
      "ali-journey",
    ],
  },
  { id: "account", label: "Account", itemIds: ["account", "health"] },
];

/** Sidebar groups from the Blue PDF (Page 5), per role. */
const ROLE_AREAS: Record<string, { id: string; label: string; itemIds: string[] }[]> = {
  super_admin: [
    { id: "overview", label: "Overview", itemIds: ["home", "operational-search"] },
    {
      id: "platform",
      label: "Platform",
      itemIds: [
        "organisations",
        "registration-approvals",
        "platform-admin",
        "governance",
        "audit",
        "backups",
        "performance",
      ],
    },
    { id: "ai", label: "AI", itemIds: ["ai-feature-flags", "ai-activity", "ai-costs"] },
    { id: "insights", label: "Insights", itemIds: ["reports", "finance"] },
  ],
  organisation_admin: [
    { id: "overview", label: "Overview", itemIds: ["home", "communications", "workload"] },
    { id: "people", label: "People", itemIds: ["tenants", "support-audit", "case-assignments", "rota", "lms"] },
    { id: "housing", label: "Housing", itemIds: ["properties", "housing-applications", "waiting-list", "documents"] },
    { id: "operations", label: "Operations", itemIds: ["org-workflows", "maintenance", "complaints", "incidents"] },
    { id: "community", label: "Community", itemIds: ["community-directory", "wellbeing-resources"] },
    { id: "insights", label: "Insights", itemIds: ["reports", "finance", "automation", "integrations", "ai-activity"] },
  ],
  landlord: [
    { id: "overview", label: "Overview", itemIds: ["home"] },
    { id: "portfolio", label: "Portfolio", itemIds: ["properties", "rooms", "room-occupancy", "rent-payments"] },
    { id: "operations", label: "Operations", itemIds: ["maintenance", "inspections", "complaints"] },
    { id: "compliance", label: "Compliance", itemIds: ["documents", "council-portal"] },
    { id: "insights", label: "Insights", itemIds: ["reports"] },
  ],
  support_worker: [
    { id: "my_work", label: "My work", itemIds: ["home", "visits", "tasks", "handovers", "rota"] },
    { id: "records", label: "Records", itemIds: ["daily-logs", "support-plans-dashboard", "support-audit", "case-summaries", "notes-analysis"] },
    { id: "safety", label: "Safety", itemIds: ["safeguarding", "safeguarding-alerts", "incidents"] },
    { id: "community", label: "Community", itemIds: ["employment-support", "benefits-navigator"] },
    { id: "me", label: "Me", itemIds: ["lms"] },
  ],
  contractor: [
    { id: "work", label: "Work", itemIds: ["contractor-marketplace", "maintenance"] },
    { id: "records", label: "Records", itemIds: ["documents", "finance"] },
    { id: "me", label: "Me", itemIds: ["account"] },
  ],
  tenant: [
    { id: "my_home", label: "My home", itemIds: ["account", "maintenance", "rent-payments"] },
    { id: "support", label: "Support", itemIds: ["support-plans-dashboard", "communications", "benefits-navigator"] },
    { id: "me", label: "Me", itemIds: ["documents", "account"] },
  ],
};

function pushArea(
  areas: NavArea[],
  placed: Set<string>,
  byId: Map<string, NavItem>,
  area: { id: string; label: string; itemIds: string[] },
) {
  const areaItems: NavItem[] = [];
  for (const id of area.itemIds) {
    const item = byId.get(id);
    if (item && !placed.has(item.href)) {
      areaItems.push(item);
      placed.add(item.href);
    }
  }
  if (areaItems.length > 0) {
    areas.push({ id: area.id, label: area.label, items: areaItems });
  }
}

/** Groups visible items into the sidebar areas from the Blue PDF. */
export function groupNavItemsByArea(items: NavItem[], role?: string | null): NavArea[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const placed = new Set<string>();
  const areas: NavArea[] = [];
  const roleConfig = ROLE_AREAS[role ?? ""];

  if (roleConfig && roleConfig.length > 0) {
    for (const area of roleConfig) {
      pushArea(areas, placed, byId, area);
    }
    return areas;
  }

  for (const area of NAV_AREAS) {
    pushArea(areas, placed, byId, area);
  }
  const leftovers = items.filter((item) => !placed.has(item.href));
  if (leftovers.length > 0) {
    areas.push({ id: "more", label: "More", items: leftovers });
  }
  return areas;
}

export function isNavItemActive(item: NavItem, currentPath: string): boolean {
  if (item.href === "/dashboard") {
    return (
      currentPath === "/dashboard" ||
      currentPath === "/dashboard/super-admin" ||
      currentPath === "/dashboard/organisation-admin" ||
      currentPath === "/dashboard/landlord" ||
      currentPath === "/dashboard/support-worker"
    );
  }
  return currentPath === item.href || currentPath.startsWith(`${item.href}/`);
}

export function groupNavItems(items: NavItem[]): Record<string, NavItem[]> {
  const groups: Record<string, NavItem[]> = {
    primary: [],
    records: [],
    platform: [],
    account: [],
  };
  for (const item of items) {
    const key = item.section ?? "primary";
    groups[key] = groups[key] ?? [];
    groups[key].push(item);
  }
  return groups;
}
